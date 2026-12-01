'use strict';

// Fixture-based tests: each provider maps its real API shape correctly,
// without touching the network.

const test = require('node:test');
const assert = require('node:assert/strict');
const { PROVIDERS } = require('../src/boards/providers');
const { normalizeBoardJob, cleanText, toIso } = require('../src/boards/normalize');

const byId = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

function fakeFetch(responses) {
  const urls = [];
  return {
    urls,
    fetchJson: async (url) => {
      urls.push(url);
      const host = new URL(url).hostname;
      const value = responses[host];
      return typeof value === 'function' ? value(url) : value;
    },
  };
}

test('there are exactly 5 providers with unique ids', () => {
  assert.equal(PROVIDERS.length, 5);
  assert.equal(new Set(PROVIDERS.map((p) => p.id)).size, 5);
});

test('remotive maps fields and passes the search', async () => {
  const f = fakeFetch({
    'remotive.com': {
      jobs: [{ id: 1, url: 'https://remotive.com/remote-jobs/x', title: 'Dev &amp; Ops', company_name: 'Acme ',
        candidate_required_location: 'USA', publication_date: '2026-11-25T11:26:35', salary: '$100k', tags: ['go'], description: '<p>Hi</p>' }],
    },
  });
  const [job] = await byId.remotive.fetchJobs({ keywords: 'go dev' }, f);
  assert.equal(new URL(f.urls[0]).searchParams.get('search'), 'go dev');
  assert.equal(job.id, 'remotive:1');
  assert.equal(job.title, 'Dev & Ops');
  assert.equal(job.company, 'Acme');
  assert.equal(job.postedAt, '2026-11-25T11:26:35.000Z');
  assert.equal(job.sourceName, 'Remotive');
});

test('remoteok skips the legal notice and formats salary', async () => {
  const f = fakeFetch({
    'remoteok.com': [
      { legal: 'terms' },
      { id: '9', position: 'Engineer', company: 'Co', location: '', date: '2026-11-30T03:40:43+00:00',
        salary_min: 100000, salary_max: 150000, tags: ['js'], url: 'https://remoteOK.com/remote-jobs/x' },
    ],
  });
  const jobs = await byId.remoteok.fetchJobs({ keywords: 'anything' }, f);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].location, 'Worldwide');
  assert.equal(jobs[0].salary, '$100K – $150K/yr');
});

test('himalayas paginates and joins location restrictions', async () => {
  const page = (n) => Array.from({ length: n }, (_, i) => ({
    guid: `https://himalayas.app/companies/c/jobs/${i}`, title: `T${i}`, companyName: 'C',
    locationRestrictions: ['Canada', 'United States'], pubDate: 1795109232, categories: [],
    minSalary: 75, maxSalary: 95, salaryPeriod: 'hourly',
  }));
  const f = fakeFetch({ 'himalayas.app': (url) => ({ jobs: new URL(url).searchParams.get('page') === '1' ? page(20) : page(3) }) });
  const jobs = await byId.himalayas.fetchJobs({ keywords: 'x' }, f);
  assert.equal(f.urls.length, 2);
  assert.equal(jobs.length, 23);
  assert.equal(jobs[0].location, 'Canada, United States');
  assert.equal(jobs[0].salary, '$75 – $95/hr');
});

test('jobicy asks for US jobs and uses the full description', async () => {
  const f = fakeFetch({
    'jobicy.com': { jobs: [{ id: 5, url: 'https://jobicy.com/jobs/5', jobTitle: 'AI Eng', companyName: 'Arize', jobGeo: 'USA',
      pubDate: '2026-11-30T17:16:48+00:00', jobIndustry: ['Software'], jobExcerpt: 'short', jobDescription: '<p>Full text</p>' }] },
  });
  const [j] = await byId.jobicy.fetchJobs({ keywords: 'ai' }, f);
  assert.equal(new URL(f.urls[0]).searchParams.get('geo'), 'usa');
  assert.equal(j.id, 'jobicy:5');
  assert.equal(j.description, 'Full text');
});

test('we work remotely parses the RSS feed', async () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item>
      <title>Acme Inc: Senior Backend Engineer</title>
      <region>USA Only</region>
      <link>https://weworkremotely.com/remote-jobs/acme-senior-backend-engineer</link>
      <guid>https://weworkremotely.com/remote-jobs/acme-senior-backend-engineer</guid>
      <pubDate>Mon, 30 Nov 2026 15:04:05 +0000</pubDate>
      <skills>Go, Postgres and AWS</skills>
      <category>Programming</category>
      <description>&lt;p&gt;Build &amp;amp; ship.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;/ul&gt;&lt;script&gt;alert(1)&lt;/script&gt;</description>
    </item>
  </channel></rss>`;
  const f = { fetchText: async () => xml };
  const [w] = await byId.weworkremotely.fetchJobs({ keywords: 'x' }, f);
  assert.equal(w.company, 'Acme Inc');
  assert.equal(w.title, 'Senior Backend Engineer');
  assert.equal(w.location, 'USA Only');
  assert.equal(w.postedAt, '2026-11-30T15:04:05.000Z');
  assert.deepEqual(w.tags, ['Programming', 'Go', 'Postgres', 'AWS']);
  assert.equal(w.description, 'Build & ship.\n\n• Go');
});

test('htmlToText keeps structure and drops scripts/tags', () => {
  const { htmlToText } = require('../src/boards/normalize');
  assert.equal(
    htmlToText('<h3>About</h3><p>We&rsquo;re hiring.</p><ul><li>One</li><li>Two</li></ul><script>evil()</script><img src=x onerror=alert(1)>'),
    'About\n\nWe’re hiring.\n\n• One\n• Two'
  );
});

test('normalizeBoardJob rejects unsafe or incomplete records', () => {
  const src = { id: 's', name: 'S' };
  assert.equal(normalizeBoardJob({ id: 1, title: 't', url: 'javascript:alert(1)' }, src), null);
  assert.equal(normalizeBoardJob({ id: 1, title: 't', url: 'http://insecure.example' }, src), null);
  assert.equal(normalizeBoardJob({ id: 1, title: '', url: 'https://ok.example' }, src), null);
  assert.ok(normalizeBoardJob({ id: 1, title: 't', url: 'https://ok.example' }, src));
});

test('cleanText strips tags and decodes entities; toIso handles both formats', () => {
  assert.equal(cleanText('<p>A&amp;B</p><p>it&#39;s&hellip;</p>'), "A&B it's…");
  assert.equal(toIso(0), '1970-01-01T00:00:00.000Z');
  assert.equal(toIso('nonsense'), '');
});
