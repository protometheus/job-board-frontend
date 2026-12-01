'use strict';

const fs = require('fs');
const path = require('path');

const ALLOWED_URL_PREFIX = 'https://www.linkedin.com/';
const MAX_FIELD_LENGTH = 500;

function cleanString(value, max = MAX_FIELD_LENGTH) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Normalize and validate one job record. Returns null for unusable records.
 * All data entering the store goes through here, whatever its source.
 */
function normalizeJob(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanString(String(raw.id ?? ''), 64);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;

  const title = cleanString(raw.title);
  if (!title) return null;

  const url = cleanString(raw.url, 2048);
  return {
    id,
    title,
    company: cleanString(raw.company),
    location: cleanString(raw.location),
    workplaceType: cleanString(raw.workplaceType, 50),
    postedAt: cleanString(raw.postedAt, 100),
    // Only keep links that point at LinkedIn over HTTPS (blocks javascript: etc.)
    url: url.startsWith(ALLOWED_URL_PREFIX) ? url : '',
    searchKeywords: cleanString(raw.searchKeywords, 200),
    scrapedAt: cleanString(raw.scrapedAt, 40) || new Date().toISOString(),
  };
}

function createJobStore(filePath) {
  function readAll() {
    let text;
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeJob).filter(Boolean);
  }

  function writeAll(jobs) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    // Atomic write: write to a temp file, then rename over the original.
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(jobs, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, filePath);
  }

  /**
   * @param {{ q?: string, location?: string, sort?: 'newest'|'title'|'company', limit?: number }} opts
   */
  function list({ q = '', location = '', sort = 'newest', limit = Infinity } = {}) {
    const needle = q.toLowerCase();
    const loc = location.toLowerCase();
    const jobs = readAll().filter((job) => {
      const matchesQ =
        !needle ||
        job.title.toLowerCase().includes(needle) ||
        job.company.toLowerCase().includes(needle);
      const matchesLoc = !loc || job.location.toLowerCase().includes(loc);
      return matchesQ && matchesLoc;
    });

    const sorters = {
      newest: (a, b) => b.scrapedAt.localeCompare(a.scrapedAt),
      title: (a, b) => a.title.localeCompare(b.title),
      company: (a, b) => a.company.localeCompare(b.company),
    };
    return jobs.sort(sorters[sort] || sorters.newest).slice(0, limit);
  }

  function getById(id) {
    return readAll().find((job) => job.id === id) || null;
  }

  /** Insert or update jobs by id. Returns counts of added/updated records. */
  function upsertMany(rawJobs) {
    const byId = new Map(readAll().map((job) => [job.id, job]));
    let added = 0;
    let updated = 0;
    for (const raw of rawJobs) {
      const job = normalizeJob(raw);
      if (!job) continue;
      if (byId.has(job.id)) updated += 1;
      else added += 1;
      byId.set(job.id, { ...byId.get(job.id), ...job });
    }
    writeAll([...byId.values()]);
    return { added, updated, total: byId.size };
  }

  return { list, getById, upsertMany };
}

module.exports = { createJobStore, normalizeJob };
