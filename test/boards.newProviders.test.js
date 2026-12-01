'use strict';

// Fixture tests for the 10 boards added alongside the original 5 (no network).

const test = require('node:test');
const assert = require('node:assert/strict');
const { PROVIDERS } = require('../src/boards/providers');
const { ALLOWED_HOSTS } = require('../src/boards/http');
const { parseHiringLine } = require('../src/boards/providers/hackerNews');

const byId = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));

function rss(...items) {
  return `<?xml version="1.0"?><rss><channel>${items.map((i) => `<item>${i}</item>`).join('')}</channel></rss>`;
}

/** Records every URL requested, so tests can also check the host allowlist. */
function fakeFetchers({ json, text }) {
  const urls = [];
  return {
    urls,
    fetchJson: async (url) => {
      urls.push(url);
      return typeof json === 'function' ? json(url) : json;
    },
    fetchText: async (url) => {
      urls.push(url);
      return text;
    },
  };
}

test('there are 15 boards, all hosts allowlisted', async () => {
  assert.equal(PROVIDERS.length, 15);
  assert.equal(new Set(PROVIDERS.map((p) => p.id)).size, 15);
  for (const p of PROVIDERS) {
    const f = fakeFetchers({ json: { jobs: [], data: [], hits: [], children: [] }, text: rss() });
    await p.fetchJobs({ keywords: 'x' }, f);
    for (const url of f.urls) assert.ok(ALLOWED_HOSTS.has(new URL(url).hostname), `${p.id}: ${url}`);
  }
});

test('working nomads maps its JSON feed', async () => {
  const f = fakeFetchers({
    json: [{ url: 'https://www.workingnomads.com/jobs/a', title: 'Backend Engineer', company_name: 'Acme', category_name: 'Development',
      tags: 'go,aws', location: 'USA', pub_date: '2026-11-30T10:00:00-05:00', description: '<p>Hi</p>' }],
  });
  const [j] = await byId.workingnomads.fetchJobs({}, f);
  assert.equal(j.company, 'Acme');
  assert.equal(j.location, 'USA');
  assert.deepEqual(j.tags, ['Development', 'go', 'aws']);
  assert.equal(j.postedAt, '2026-11-30T15:00:00.000Z');
});

test('jobspresso splits company and location out of dc:creator', async () => {
  const text = rss(`<title>Senior Engineer</title><link>https://jobspresso.co/job/x/</link><guid>https://jobspresso.co/job/x/</guid>
    <dc:creator><![CDATA[Brighterway<br>⚲&nbsp;United States]]></dc:creator><pubDate>Mon, 30 Nov 2026 20:19:27 +0000</pubDate>
    <description><![CDATA[<p>Build things.</p>]]></description>`);
  const [j] = await byId.jobspresso.fetchJobs({}, fakeFetchers({ text }));
  assert.equal(j.company, 'Brighterway');
  assert.equal(j.location, 'United States');
  assert.equal(j.description, 'Build things.');
});

test('"Role at Company" boards infer US eligibility from the description', async () => {
  const text = rss(
    `<title>Platform Engineer at Acme</title><link>https://remotefirstjobs.com/a</link><guid>a</guid>
     <pubDate>Mon, 30 Nov 2026 20:19:04 +0000</pubDate><description>&lt;p&gt;Remote (US only). Build infra.&lt;/p&gt;</description>`,
    `<title>Analyst at Beta</title><link>https://remotefirstjobs.com/b</link><guid>b</guid>
     <pubDate>Mon, 30 Nov 2026 20:19:04 +0000</pubDate><description>&lt;p&gt;Join us from anywhere!&lt;/p&gt;</description>`
  );
  const jobs = await byId.remotefirstjobs.fetchJobs({}, fakeFetchers({ text }));
  assert.equal(jobs[0].title, 'Platform Engineer');
  assert.equal(jobs[0].company, 'Acme');
  assert.match(jobs[0].location, /Remote \(US only\)/);
  assert.equal(jobs[1].location, '', 'no explicit US statement → no location (excluded later)');
});

test('larajobs uses job:location and derives workplace type', async () => {
  const text = rss(`<title>Senior Developer</title><link>https://larajobs.com/job/1</link><guid>https://larajobs.com/job/1</guid>
    <pubDate>Wed, 25 Nov 2026 18:32:27 +0000</pubDate><job:location>Remote, USA</job:location><job:company>Acme</job:company>
    <job:salary>$120k</job:salary><job:tags>php,vue</job:tags>`);
  const [j] = await byId.larajobs.fetchJobs({}, fakeFetchers({ text }));
  assert.equal(j.location, 'Remote, USA');
  assert.equal(j.workplaceType, 'Remote');
  assert.deepEqual(j.tags, ['Laravel', 'php', 'vue']);
});

test('dribbble parses "Company is hiring for a position of Role in Place"', async () => {
  const text = rss(`<title>Anchour is hiring for a position of Senior UI Designer in Maine</title>
    <link>https://dribbble.com/jobs/1</link><guid>https://dribbble.com/jobs/1</guid><pubDate>Mon, 30 Nov 2026 14:51:21 -0500</pubDate>
    <description>&lt;p&gt;This is a remote-friendly role.&lt;/p&gt;</description>`);
  const [j] = await byId.dribbble.fetchJobs({}, fakeFetchers({ text }));
  assert.equal(j.company, 'Anchour');
  assert.equal(j.title, 'Senior UI Designer');
  assert.equal(j.location, 'Maine');
  assert.equal(j.workplaceType, 'Remote');
});

test('hacker news: parses the latest Who is hiring thread', async () => {
  const json = (url) =>
    url.includes('/search_by_date')
      ? { hits: [{ title: 'Ask HN: Who is hiring? (November 2026)', objectID: '123' }] }
      : {
          children: [
            { id: 1, created_at: '2026-11-02T16:05:00Z', text: 'Synteq | Growth Lead &amp; Systems Administrator | Austin, TX | REMOTE (US) | Full-time<p>We run hardware.' },
            { id: 2, created_at: '2026-11-02T16:06:00Z', text: null },
          ],
        };
  const f = fakeFetchers({ json });
  const jobs = await byId.hackernews.fetchJobs({}, f);
  assert.equal(jobs.length, 1, 'deleted comments are skipped');
  assert.equal(jobs[0].company, 'Synteq');
  assert.equal(jobs[0].title, 'Growth Lead & Systems Administrator');
  assert.equal(jobs[0].location, 'Austin, TX, REMOTE (US)');
  assert.equal(jobs[0].workplaceType, 'Remote');
  assert.equal(jobs[0].url, 'https://news.ycombinator.com/item?id=1');
});

test('parseHiringLine handles common layouts', () => {
  assert.deepEqual(parseHiringLine('Shepherd (Series B) | ONSITE | San Francisco, CA'), {
    company: 'Shepherd', title: '', location: 'ONSITE, San Francisco, CA', workplaceType: 'On-site',
  });
  const p = parseHiringLine('Acme (YC W24) | Senior Backend Engineer | Remote (US/Canada) | Full-time | $180k');
  assert.equal(p.company, 'Acme');
  assert.equal(p.title, 'Senior Backend Engineer');
  assert.equal(p.workplaceType, 'Remote');
  assert.equal(parseHiringLine('No pipes here at all'), null);
});
