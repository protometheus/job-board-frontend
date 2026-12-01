'use strict';

/**
 * Every job from every board passes through normalizeBoardJob() so the rest of
 * the app sees one shape and only safe values. API data is untrusted: all text,
 * including descriptions, is reduced to plain text (no HTML reaches the browser).
 */

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™',
};

const DESCRIPTION_MAX = 10_000;

function decodeEntities(s) {
  return String(s).replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, code) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Strip tags, decode entities, collapse whitespace, cap length (single line). */
function cleanText(value, max = 300) {
  if (value === null || value === undefined) return '';
  return decodeEntities(String(value).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * HTML job description → readable plain text. Keeps paragraph breaks and list
 * bullets; drops every tag, script and style. The result is rendered with
 * textContent, so it can never execute.
 */
function htmlToText(html, max = DESCRIPTION_MAX) {
  if (!html) return '';
  const text = decodeEntities(
    String(html)
      .replace(/<(script|style|iframe|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<\/?(p|div|h[1-6]|ul|ol|tr|table|section|article|blockquote|header|footer)[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, '')
  );
  return text
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

/** Accept only absolute https URLs; anything else (javascript:, http:, junk) becomes ''. */
function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

/** ISO string from an ISO / RFC 822 date string or a unix timestamp (seconds). */
function toIso(value) {
  if (value === null || value === undefined || value === '') return '';
  let d;
  if (typeof value === 'number') d = new Date(value * 1000);
  // ISO without a timezone ("2026-11-25T11:26:35") → treat as UTC, not local time.
  else if (/^\d{4}-\d\d-\d\dT[\d:.]+$/.test(value)) d = new Date(`${value}Z`);
  else d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

const PERIODS = { annual: '/yr', yearly: '/yr', year: '/yr', monthly: '/mo', month: '/mo', hourly: '/hr', hour: '/hr' };

function formatSalary(min, max, currency = '', period = '') {
  const fmt = (n) => (n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
  const lo = Number(min) || 0;
  const hi = Number(max) || 0;
  if (!lo && !hi) return '';
  const prefix = currency && currency !== 'USD' ? `${currency} ` : '$';
  const suffix = PERIODS[String(period).toLowerCase()] || '';
  const range = lo && hi && lo !== hi ? `${prefix}${fmt(lo)} – ${prefix}${fmt(hi)}` : `${prefix}${fmt(lo || hi)}`;
  return range + suffix;
}

/**
 * @param {object} raw provider-mapped fields (description may be HTML)
 * @param {{ id: string, name: string }} source
 */
function normalizeBoardJob(raw, source) {
  const rawId = cleanText(raw.id, 200);
  const title = cleanText(raw.title, 200);
  const url = safeUrl(raw.url);
  if (!rawId || !title || !url) return null;

  const tags = (Array.isArray(raw.tags) ? raw.tags : []).map((t) => cleanText(t, 40)).filter(Boolean).slice(0, 10);
  const description = htmlToText(raw.description);
  const company = cleanText(raw.company, 120);
  return {
    id: `${source.id}:${rawId}`,
    source: source.id,
    sourceName: source.name,
    title,
    company,
    location: cleanText(raw.location, 200),
    workplaceType: cleanText(raw.workplaceType, 20),
    postedAt: toIso(raw.postedAt),
    salary: cleanText(raw.salary, 60),
    tags,
    url,
    description,
    // Lowercased text for local matching; stripped before responses.
    searchText: [title, company, tags.join(' '), description.slice(0, 3000)].join(' ').toLowerCase(),
  };
}

module.exports = { normalizeBoardJob, cleanText, htmlToText, decodeEntities, safeUrl, toIso, formatSalary };
