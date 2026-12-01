'use strict';

/**
 * Hacker News "Ask HN: Who is hiring?" (monthly thread), via the public
 * Algolia HN API. Each top-level comment is a job post whose first line is
 * conventionally "Company | Role | Location | REMOTE/ONSITE | …".
 */

const { cleanText } = require('../normalize');
const { HOUR, mapAll } = require('./helpers');

const API = 'https://hn.algolia.com/api/v1';

const LOCATION_HINT = /\b(remote|onsite|on-site|hybrid|in[- ]office|usa?|united states|europe|worldwide|anywhere|timezone|[A-Z][a-z]+,\s*[A-Z]{2})\b/i;
const ROLE_HINT = /\b(engineer|developer|scientist|designer|manager|lead|head|architect|analyst|researcher|sre|devops|founding|intern|cto|vp)\b/i;
const NOISE = /\b(full[- ]?time|part[- ]?time|contract|visa|equity|salary|\$|€|£|series [a-e]|yc [swf]\d+|https?:)/i;

/** Parse the "A | B | C" first line of a Who-is-hiring comment. */
function parseHiringLine(firstLine) {
  const parts = cleanText(firstLine, 400)
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const [company, ...rest] = parts;
  const locations = rest.filter((p) => LOCATION_HINT.test(p) && !ROLE_HINT.test(p));
  const roles = rest.filter((p) => ROLE_HINT.test(p) && !NOISE.test(p) && !locations.includes(p));
  const where = locations.join(', ');
  return {
    company: company.replace(/\s*\((yc|series)[^)]*\)\s*$/i, ''),
    title: roles[0] || rest.find((p) => !locations.includes(p) && !NOISE.test(p)) || '',
    location: where,
    workplaceType: /\bhybrid\b/i.test(where) ? 'Hybrid' : /\bremote\b/i.test(where) ? 'Remote' : 'On-site',
  };
}

const hackernews = {
  id: 'hackernews',
  name: 'HN: Who is hiring?',
  homepage: 'https://news.ycombinator.com',
  ttlMs: 6 * HOUR, // the thread changes slowly; one request pair per 6 hours is plenty
  cacheVersion: 1,
  searchesServerSide: false,
  async fetchJobs(_query, { fetchJson }) {
    const search = await fetchJson(`${API}/search_by_date?tags=story,author_whoishiring&hitsPerPage=5`);
    const story = (search.hits || []).find((h) => /who is hiring/i.test(h.title || ''));
    if (!story) return [];
    const thread = await fetchJson(`${API}/items/${encodeURIComponent(story.objectID)}`, { maxBytes: 4 * 1024 * 1024 });

    return mapAll(this, thread.children, (c) => {
      const html = String(c.text || '');
      const parsed = parseHiringLine(html.split(/<p>/i)[0]) || {};
      return {
        id: c.id,
        title: parsed.title,
        company: parsed.company,
        location: parsed.location,
        workplaceType: parsed.workplaceType,
        postedAt: c.created_at,
        tags: ['Hacker News'],
        url: `https://news.ycombinator.com/item?id=${encodeURIComponent(c.id)}`,
        description: html,
      };
    });
  },
};

module.exports = { hackernews, parseHiringLine };
