'use strict';

/**
 * Shared building blocks for job board providers. A provider is:
 *   { id, name, homepage, ttlMs, cacheVersion, searchesServerSide, fetchJobs(query, { fetchJson, fetchText }) }
 * and returns records already passed through normalizeBoardJob().
 */

const { normalizeBoardJob, decodeEntities, cleanText } = require('../normalize');
const { parseRssItems } = require('../rss');

const HOUR = 60 * 60_000;

function mapAll(source, records, mapper) {
  return (Array.isArray(records) ? records : [])
    .map((r) => normalizeBoardJob(mapper(r), source))
    .filter(Boolean);
}

/** RSS fields may hold raw HTML (in CDATA) or entity-encoded HTML; return raw HTML either way. */
function rssHtml(value) {
  const s = String(value || '');
  return /&lt;\/?[a-z]/i.test(s) ? decodeEntities(s) : s;
}

/** "Senior Engineer at Acme" → { role: 'Senior Engineer', company: 'Acme' } (company may be ''). */
function splitRoleAtCompany(title) {
  const t = cleanText(title, 300);
  const i = t.lastIndexOf(' at ');
  return i > 0 ? { role: t.slice(0, i), company: t.slice(i + 4) } : { role: t, company: '' };
}

/** Text in the last parentheses of a title: "Solutions Engineer (Americas)" → "Americas". */
function parenthetical(text) {
  const all = [...String(text).matchAll(/\(([^()]{2,60})\)/g)];
  return all.length ? all[all.length - 1][1].trim() : '';
}

const REMOTE_WORD = /\b(remote|work from home|wfh|distributed)\b/i;
const HYBRID_WORD = /\bhybrid\b/i;

/** Remote / Hybrid / On-site from free text (title, location, start of description). */
function workplaceFrom(...texts) {
  const text = texts.filter(Boolean).join(' ');
  if (HYBRID_WORD.test(text)) return 'Hybrid';
  if (REMOTE_WORD.test(text)) return 'Remote';
  return 'On-site';
}

const RSS_FIELDS = ['title', 'link', 'guid', 'pubDate', 'description', 'content:encoded', 'dc:creator', 'category'];

/**
 * Build a provider for an RSS feed of the latest jobs (filtered locally).
 * `map(item)` returns normalizeBoardJob() input; `item.html` is the description HTML.
 */
function rssBoard({ id, name, homepage, url, ttlMs = HOUR, cacheVersion = 1, extraFields = [], map }) {
  return {
    id,
    name,
    homepage,
    ttlMs,
    cacheVersion,
    searchesServerSide: false,
    async fetchJobs(_query, { fetchText }) {
      const xml = await fetchText(url, { accept: 'application/rss+xml, application/xml, text/xml' });
      const items = parseRssItems(xml, [...RSS_FIELDS, ...extraFields]).map((item) => ({
        ...item,
        html: rssHtml(item['content:encoded'] || item.description),
      }));
      return mapAll(this, items, map);
    },
  };
}

module.exports = { HOUR, mapAll, rssHtml, rssBoard, splitRoleAtCompany, parenthetical, workplaceFrom };
