'use strict';

/**
 * Job boards with JSON APIs.
 *
 * Provider terms we honor (see CLAUDE.md):
 * - Remotive: link back + credit Remotive; fetch rarely (they suggest ≤4×/day).
 * - Remote OK: link back + credit "Remote OK"; don't use their logo.
 * - Jobicy: credit Jobicy with a direct link; apply links go to the original URL.
 * - Himalayas, Working Nomads: link back to the original posting.
 */

const { formatSalary } = require('../normalize');
const { HOUR, mapAll } = require('./helpers');

const remotive = {
  id: 'remotive',
  name: 'Remotive',
  homepage: 'https://remotive.com',
  ttlMs: 12 * HOUR, // Remotive asks for ≤4 requests/day; data is delayed 24h anyway.
  cacheVersion: 2,
  searchesServerSide: true,
  async fetchJobs({ keywords }, { fetchJson }) {
    const url = new URL('https://remotive.com/api/remote-jobs');
    if (keywords) url.searchParams.set('search', keywords);
    const body = await fetchJson(url.toString());
    return mapAll(this, body.jobs, (j) => ({
      id: j.id,
      title: j.title,
      company: j.company_name,
      location: j.candidate_required_location,
      workplaceType: 'Remote',
      postedAt: j.publication_date,
      salary: j.salary,
      tags: j.tags,
      url: j.url,
      description: j.description,
    }));
  },
};

const remoteok = {
  id: 'remoteok',
  name: 'Remote OK',
  homepage: 'https://remoteok.com',
  ttlMs: 1 * HOUR,
  cacheVersion: 2,
  searchesServerSide: false, // API returns the latest feed; we filter locally.
  async fetchJobs(_query, { fetchJson }) {
    const body = await fetchJson('https://remoteok.com/api');
    // First element is the legal notice, not a job.
    const records = Array.isArray(body) ? body.filter((r) => r && r.id && r.position) : [];
    return mapAll(this, records, (j) => ({
      id: j.id,
      title: j.position,
      company: j.company,
      location: j.location || 'Worldwide',
      workplaceType: 'Remote',
      postedAt: j.date,
      salary: formatSalary(j.salary_min, j.salary_max, '', 'annual'),
      tags: j.tags,
      url: j.url,
      description: j.description,
    }));
  },
};

const himalayas = {
  id: 'himalayas',
  name: 'Himalayas',
  homepage: 'https://himalayas.app',
  ttlMs: 1 * HOUR,
  cacheVersion: 3,
  searchesServerSide: true,
  pages: 5, // 20 results per page → up to 100
  async fetchJobs({ keywords }, { fetchJson }) {
    const jobs = [];
    for (let page = 1; page <= this.pages; page += 1) {
      const url = new URL('https://himalayas.app/jobs/api/search');
      if (keywords) url.searchParams.set('q', keywords);
      url.searchParams.set('country', 'US');
      url.searchParams.set('page', String(page));
      const body = await fetchJson(url.toString());
      const batch = mapAll(this, body.jobs, (j) => ({
        id: j.guid,
        title: j.title,
        company: j.companyName,
        location: (j.locationRestrictions || []).join(', ') || 'Worldwide',
        workplaceType: 'Remote',
        postedAt: j.pubDate,
        salary: formatSalary(j.minSalary, j.maxSalary, j.currency || '', j.salaryPeriod),
        tags: j.categories,
        url: j.guid,
        description: j.description || j.excerpt,
      }));
      jobs.push(...batch);
      if (batch.length < 20) break;
    }
    return jobs;
  },
};

const jobicy = {
  id: 'jobicy',
  name: 'Jobicy',
  homepage: 'https://jobicy.com',
  ttlMs: 1 * HOUR,
  cacheVersion: 3,
  searchesServerSide: true,
  async fetchJobs({ keywords }, { fetchJson }) {
    const url = new URL('https://jobicy.com/api/jobs');
    if (keywords) url.searchParams.set('search', keywords);
    url.searchParams.set('geo', 'usa');
    url.searchParams.set('limit', '100');
    const body = await fetchJson(url.toString());
    return mapAll(this, body.jobs, (j) => ({
      id: j.id,
      title: j.jobTitle,
      company: j.companyName,
      location: j.jobGeo,
      workplaceType: 'Remote',
      postedAt: j.pubDate,
      salary: formatSalary(j.salaryMin ?? j.annualSalaryMin, j.salaryMax ?? j.annualSalaryMax, j.salaryCurrency || '', j.salaryPeriod || 'annual'),
      tags: j.jobIndustry,
      url: j.url,
      description: j.jobDescription || j.jobExcerpt,
    }));
  },
};

const workingnomads = {
  id: 'workingnomads',
  name: 'Working Nomads',
  homepage: 'https://www.workingnomads.com',
  ttlMs: 1 * HOUR,
  cacheVersion: 1,
  searchesServerSide: false, // API returns the latest feed; we filter locally.
  async fetchJobs(_query, { fetchJson }) {
    const body = await fetchJson('https://www.workingnomads.com/api/exposed_jobs/');
    return mapAll(this, body, (j) => ({
      id: j.url,
      title: j.title,
      company: j.company_name,
      location: j.location,
      workplaceType: 'Remote',
      postedAt: j.pub_date,
      tags: [j.category_name, ...String(j.tags || '').split(',')].filter(Boolean),
      url: j.url,
      description: j.description,
    }));
  },
};

module.exports = { remotive, remoteok, himalayas, jobicy, workingnomads };
