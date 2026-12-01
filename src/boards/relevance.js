'use strict';

/**
 * Keyword relevance for job board results.
 *
 * - Whole-word matching with common suffixes: "engineer" matches "engineers" and
 *   "engineering", but "java" doesn't match "javascript".
 * - Synonyms: "software engineer" also matches "Software Developer";
 *   "frontend" matches "front-end" and "front end".
 * - Seniority words ("senior", "staff", "lead", …) are a bonus, not a
 *   requirement, so "senior software engineer" still finds "Software Engineer".
 * - Filler words ("remote", "jobs", "the", …) are ignored.
 *
 * A job matches when every required term is in its title, or when every
 * required term appears somewhere and at least one is in the title. A single
 * term may match outside the title ("python" finds a backend role that uses
 * Python) only if it's one of the job's tags or is mentioned at least twice,
 * so a passing mention in a long description doesn't count.
 */

const STOP_WORDS = new Set(['and', 'or', 'the', 'a', 'an', 'of', 'in', 'for', 'to', 'with', 'at', 'remote', 'job', 'jobs',
  'position', 'positions', 'role', 'roles', 'opening', 'openings', 'hiring', 'us', 'usa', 'work', 'from', 'home']);
const SENIORITY = new Set(['senior', 'sr', 'junior', 'jr', 'staff', 'principal', 'lead', 'mid', 'entry', 'level',
  'ii', 'iii', 'iv', 'intern', 'associate', 'head', 'chief']);

// Each group's members are interchangeable in queries and titles.
const SYNONYM_GROUPS = [
  ['engineer', 'developer', 'programmer', 'swe', 'coder'],
  ['frontend', 'front-end', 'front end'],
  ['backend', 'back-end', 'back end'],
  ['fullstack', 'full-stack', 'full stack'],
  ['devops', 'sre', 'site reliability', 'platform engineer'],
  ['ml', 'machine learning'],
  ['ai', 'artificial intelligence'],
  ['js', 'javascript'],
  ['ts', 'typescript'],
  ['go', 'golang'],
  ['k8s', 'kubernetes'],
  ['ux', 'user experience'],
  ['ui', 'user interface'],
  ['qa', 'quality assurance', 'test automation', 'sdet'],
  ['security', 'cybersecurity', 'infosec', 'appsec'],
  ['data scientist', 'data science'],
  ['pm', 'product manager'],
  ['ios', 'swift'],
];
const SYNONYMS = new Map();
for (const group of SYNONYM_GROUPS) for (const word of group) SYNONYMS.set(word, group);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[- ]/g, '[- ]?');

/** Whole-word regex for a term and its synonyms, tolerating plural/-ing/-ed/-er suffixes. */
function termPattern(term) {
  const alternatives = (SYNONYMS.get(term) || [term]).map(escape).join('|');
  return new RegExp(`(?<![a-z0-9])(?:${alternatives})(?:s|es|ing|ed|er|ers)?(?![a-z0-9])`, 'i');
}

/** Split a query into multi-word synonym phrases first ("machine learning"), then words. */
function tokenize(keywords) {
  let text = ` ${String(keywords).toLowerCase().replace(/\s+/g, ' ').trim()} `;
  const phrases = [];
  for (const key of [...SYNONYMS.keys()].filter((k) => k.includes(' ')).sort((a, b) => b.length - a.length)) {
    if (text.includes(` ${key} `)) {
      phrases.push(key);
      text = text.replace(` ${key} `, ' ');
    }
  }
  const words = text.split(' ').map((w) => w.replace(/^[^a-z0-9+#.]+|[^a-z0-9+#]+$/g, '')).filter(Boolean);
  return [...phrases, ...words];
}

/** @returns {{ required: RegExp[], soft: RegExp[], phrase: string }} */
function buildQuery(keywords) {
  const tokens = tokenize(keywords).filter((t) => !STOP_WORDS.has(t));
  return {
    required: tokens.filter((t) => !SENIORITY.has(t)).map(termPattern),
    soft: tokens.filter((t) => SENIORITY.has(t)).map(termPattern),
    phrase: String(keywords).trim().toLowerCase().replace(/\s+/g, ' '),
  };
}

/**
 * Relevance score; 0 means "not a match".
 *   +4 every required term in the title, +2 some in the title, +1 all anywhere,
 *   +3 the exact query phrase in the title, +1 per matched seniority word.
 */
function countMatches(re, text) {
  return (String(text).match(new RegExp(re.source, 'gi')) || []).length;
}

/** For a single-term query matched outside the title: a tag, or at least two mentions. */
function strongOutsideTitle(job, re) {
  return (job.tags || []).some((tag) => re.test(tag)) || countMatches(re, job.searchText) >= 2;
}

function relevance(job, query) {
  if (query.required.length === 0 && query.soft.length === 0) return 1;
  const title = job.title;
  const text = job.searchText;
  const inTitle = query.required.filter((re) => re.test(title)).length;
  const allInTitle = inTitle === query.required.length;
  const allAnywhere = query.required.every((re) => re.test(title) || re.test(text));
  const matches =
    query.required.length === 0 ||
    allInTitle ||
    (allAnywhere && inTitle > 0) ||
    (query.required.length === 1 && allAnywhere && strongOutsideTitle(job, query.required[0]));
  if (!matches) return 0;

  const softHits = query.soft.filter((re) => re.test(title)).length;
  return (allInTitle ? 4 : 0) + (inTitle > 0 ? 2 : 0) + (allAnywhere ? 1 : 0) +
    (query.phrase && title.toLowerCase().includes(query.phrase) ? 3 : 0) + softHits + 1;
}

module.exports = { buildQuery, relevance, tokenize };
