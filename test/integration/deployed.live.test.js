'use strict';

// Drives a running web app (npm run services:start, or the deployed Cloud Run service) over HTTP.
// Skipped unless LIVE_BASE_URL is set; see test/integration/live.js. Run with: npm run test:integration.
// It changes state: it uploads a made-up resume, edits and deletes it, and clears the search cache.

const test = require('node:test');
const assert = require('node:assert/strict');
const { enabled, get, send, call } = require('./live');
const { makeDocx } = require('./docx');

const opts = { skip: enabled ? false : 'LIVE_BASE_URL is not set' };
const names = (body) => new Set(body.skills.map((s) => s.name));

test('pages are served with security headers', opts, async () => {
  for (const [path, marker] of [['/', 'Job'], ['/resume.html', 'Resume'], ['/about.html', 'About']]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers['content-type'], /^text\/html/);
    assert.ok(res.text.includes(marker), `${path} has its content`);
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.equal(res.headers['x-powered-by'], undefined);
  }
});

test('an unknown page is the 404 page; an unlisted API path is a JSON 404', opts, async () => {
  const page = await get('/no-such-page');
  assert.equal(page.status, 404);
  assert.match(page.headers['content-type'], /^text\/html/);
  const api = await get('/api/jobs');
  assert.equal(api.status, 404);
  assert.deepEqual(api.json(), { error: 'Not found' });
});

test('the hashed script bundle is served and cached for a year', opts, async () => {
  const html = (await get('/')).text;
  const bundle = html.match(/src="(\/js\/[\w.-]+\.js)"/);
  assert.ok(bundle, 'index.html references a script');
  const hashed = /\.[0-9a-f]{10}\.js$/.test(bundle[1]);
  if (!hashed) return; // an unbundled checkout (local dev) serves the plain files
  const res = await get(bundle[1]);
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /javascript/);
  assert.match(res.headers['cache-control'], /immutable/);
});

test('boards, search and titles go through the proxy', opts, async () => {
  const boards = await get('/api/boards');
  assert.equal(boards.status, 200);
  const list = boards.json().boards;
  assert.ok(list.length >= 5);
  for (const b of list) assert.ok(b.id && b.name && b.homepage.startsWith('https://'), JSON.stringify(b));

  const q = new URLSearchParams({ sources: list.map((b) => b.id).join(','), q: 'software engineer', maxAge: '90' });
  const search = await call('GET', `/api/boards/search?${q}`, { timeout: 300_000 });
  assert.equal(search.status, 200, search.text.slice(0, 300));
  const body = search.json();
  for (const key of ['jobs', 'total', 'page', 'pageSize', 'sources']) assert.ok(key in body, `search lacks ${key}`);
  assert.ok(body.sources.some((s) => !s.error), 'at least one board answered');
  for (const job of body.jobs) {
    for (const field of ['url', 'applyUrl']) if (job[field]) assert.ok(job[field].startsWith('https://'), `${job.id} ${field}`);
    assert.ok(['Remote', 'Hybrid'].includes(job.workplaceType), `${job.id} workplaceType ${job.workplaceType}`);
    assert.equal('searchText' in job, false);
  }

  const titles = await get('/api/titles?q=engineer&limit=5');
  assert.equal(titles.status, 200);
  const found = titles.json().titles;
  assert.ok(found.length > 0 && found.length <= 5);
});

test('the resume flow: upload, retarget, edit skills, delete', opts, async (t) => {
  t.after(() => send('DELETE', '/api/resume'));
  const upload = await send('PUT', '/api/resume', {
    filename: 'jane-doe.docx', contentBase64: makeDocx().toString('base64'), targetRole: 'Backend Engineer',
  });
  assert.equal(upload.status, 200, upload.text.slice(0, 300));
  const saved = upload.json();
  assert.ok(names(saved).has('Go') && names(saved).has('PostgreSQL'));
  assert.equal(saved.filename, 'jane-doe.docx');
  assert.ok(saved.target && typeof saved.ats.score === 'number');

  assert.equal((await get('/api/resume')).status, 200);

  const retarget = await send('PUT', '/api/resume/target', { targetRole: 'Data Engineer' });
  assert.equal(retarget.status, 200);
  assert.equal(retarget.json().target.title, 'Data Engineer');

  const edit = await send('PUT', '/api/resume/skills', { add: ['Rust'], remove: ['Python'] });
  assert.equal(edit.status, 200);
  assert.ok(names(edit.json()).has('Rust') && !names(edit.json()).has('Python'));
  assert.equal((await send('PUT', '/api/resume/skills', { add: ['Not A Real Skill'] })).status, 400);

  assert.equal((await send('DELETE', '/api/resume')).status, 200);
  assert.equal((await get('/api/resume')).status, 404);
});

test('the cache clears with the allowed Origin; a foreign or missing Origin is refused', opts, async () => {
  const cleared = await send('POST', '/api/cache/clear', {});
  assert.equal(cleared.status, 200);
  assert.equal(typeof cleared.json().cleared, 'number');

  assert.equal((await send('POST', '/api/cache/clear', {}, { origin: 'https://evil.example' })).status, 403);
  const noOrigin = await call('POST', '/api/cache/clear', { headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noOrigin.status, 403);
  assert.notEqual((await get('/api/cache/clear')).status, 200, 'GET must not clear the cache');
});
