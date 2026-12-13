'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createApp } = require('../src/app');
const { loopbackUrl } = require('../src/config');

/** A job as the backend returns it; applyUrl is a direct application link. */
const FAKE_JOB = {
  title: 'Go Engineer', sourceName: 'Remotive', url: 'https://remotive.com/job/1',
  applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
};

/** A fake Go backend that records requests and answers with canned JSON. */
async function startFakeBackend() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      const status = req.url.includes('sort=evil') ? 400 : 200;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(status === 400 ? { error: 'sort must be one of: …' } : { ok: true, path: req.url, jobs: [FAKE_JOB] }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => server.close() };
}

async function withServer(fn, { backendUrl } = {}) {
  const backend = await startFakeBackend();
  // Port is only known after listen, so build the app lazily with the real port.
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  server.on('request', createApp({ backendUrl: backendUrl || backend.url, port }));
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base, backend);
  } finally {
    server.close();
    backend.close();
  }
}

test('responses include security headers', () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.ok(res.headers.get('content-security-policy').includes("default-src 'self'"));
    assert.equal(res.headers.get('x-powered-by'), null);
  }));

test('the self-hosted font is served as woff2 and the stylesheet references it', () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/fonts/inter-latin-wght-normal.woff2`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'font/woff2');
    assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString(), 'wOF2');
    const css = await (await fetch(`${base}/styles.css`)).text();
    assert.ok(css.includes('/fonts/inter-latin-wght-normal.woff2') && css.includes('font-display: swap'));
  }));

test('requests with a foreign Host header are rejected before reaching the backend (DNS rebinding)', () =>
  withServer(async (base, backend) => {
    const { port } = new URL(base);
    const status = await new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/boards', headers: { Host: `evil.example:${port}` } }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', reject);
    });
    assert.equal(status, 403);
    assert.equal(backend.requests.length, 0);
  }));

test('GET /api/boards and /api/boards/search are forwarded with the query string intact', () =>
  withServer(async (base, backend) => {
    assert.deepEqual(await (await fetch(`${base}/api/boards`)).json(), { ok: true, path: '/api/boards', jobs: [FAKE_JOB] });
    const qs = 'q=%20go%20&location=USA&sources=remotive,jobicy&sort=newest&page=3&maxAge=7';
    const res = await fetch(`${base}/api/boards/search?${qs}`);
    assert.equal(res.status, 200);
    assert.equal(backend.requests[1].url, `/api/boards/search?${qs}`);
    assert.equal(backend.requests[1].headers.host, new URL(backend.url).host, 'Host is the backend, not the browser');
  }));

test('backend status codes and error bodies pass through', () =>
  withServer(async (base) => {
    const res = await fetch(`${base}/api/boards/search?sources=remotive&sort=evil`);
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /sort must be/);
  }));

test('POST /api/cache/clear: guarded here, then forwarded with Origin and JSON body', () =>
  withServer(async (base, backend) => {
    const post = (headers) => fetch(`${base}/api/cache/clear`, { method: 'POST', headers, body: '{}' });
    assert.equal((await post({ 'Content-Type': 'application/json', Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ 'Content-Type': 'application/json' })).status, 403, 'missing Origin');
    assert.equal(backend.requests.length, 0, 'cross-site requests never reach the backend');

    const ok = await post({ 'Content-Type': 'application/json', Origin: base });
    assert.equal(ok.status, 200);
    const fwd = backend.requests[0];
    assert.equal(fwd.method, 'POST');
    assert.equal(fwd.url, '/api/cache/clear');
    assert.equal(fwd.headers.origin, base);
    assert.match(fwd.headers['content-type'], /application\/json/);
    assert.equal(fwd.body, '{}');
  }));

test('/api/resume: GET, PUT and DELETE are forwarded; PUT and DELETE are guarded and keep their JSON bodies', () =>
  withServer(async (base, backend) => {
    const json = { 'Content-Type': 'application/json', Origin: base };
    const upload = JSON.stringify({ filename: 'cv.txt', contentBase64: Buffer.from('Go and Python').toString('base64') });
    assert.equal((await fetch(`${base}/api/resume`, { method: 'PUT', headers: { ...json, Origin: 'https://evil.example' }, body: upload })).status, 403);
    assert.equal((await fetch(`${base}/api/resume`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    assert.equal(backend.requests.length, 0, 'cross-site resume changes never reach the backend');

    assert.equal((await fetch(`${base}/api/resume`)).status, 200);
    assert.equal((await fetch(`${base}/api/resume`, { method: 'PUT', headers: json, body: upload })).status, 200);
    assert.equal((await fetch(`${base}/api/resume`, { method: 'DELETE', headers: json, body: '{}' })).status, 200);
    assert.deepEqual(backend.requests.map((r) => [r.method, r.url]), [['GET', '/api/resume'], ['PUT', '/api/resume'], ['DELETE', '/api/resume']]);
    assert.equal(backend.requests[0].body, '', 'GET sends no body');
    assert.deepEqual(JSON.parse(backend.requests[1].body), JSON.parse(upload));
    assert.equal(backend.requests[1].headers.origin, base);
    assert.equal(backend.requests[2].body, '{}');
  }));

test('/api/resume/target: PUT is forwarded with its JSON body, guarded, and keeps the 10 kB limit', () =>
  withServer(async (base, backend) => {
    const json = { 'Content-Type': 'application/json', Origin: base };
    const body = JSON.stringify({ targetRole: 'Senior Go Engineer' });
    assert.equal((await fetch(`${base}/api/resume/target`, { method: 'PUT', headers: { ...json, Origin: 'https://evil.example' }, body })).status, 403);
    const big = await fetch(`${base}/api/resume/target`, { method: 'PUT', headers: json, body: JSON.stringify({ targetRole: 'x'.repeat(11 * 1024) }) });
    assert.equal(big.status, 413, 'only the upload itself gets the 14 MB limit');
    assert.equal(backend.requests.length, 0);

    assert.equal((await fetch(`${base}/api/resume/target`, { method: 'PUT', headers: json, body })).status, 200);
    assert.deepEqual(backend.requests.map((r) => [r.method, r.url]), [['PUT', '/api/resume/target']]);
    assert.deepEqual(JSON.parse(backend.requests[0].body), { targetRole: 'Senior Go Engineer' });
    assert.equal(backend.requests[0].headers.origin, base);
    assert.equal((await fetch(`${base}/api/resume/target`)).status, 404, 'GET is not allowlisted');
  }));

test('skill corrections: GET /api/skills and PUT /api/resume/skills are forwarded; the PUT is guarded', () =>
  withServer(async (base, backend) => {
    const json = { 'Content-Type': 'application/json', Origin: base };
    const body = JSON.stringify({ add: ['Kubernetes'], remove: ['Java'] });
    assert.equal((await fetch(`${base}/api/resume/skills`, { method: 'PUT', headers: { ...json, Origin: 'https://evil.example' }, body })).status, 403);
    assert.equal(backend.requests.length, 0);
    assert.equal((await fetch(`${base}/api/skills`)).status, 200);
    assert.equal((await fetch(`${base}/api/resume/skills`, { method: 'PUT', headers: json, body })).status, 200);
    assert.deepEqual(backend.requests.map((r) => [r.method, r.url]), [['GET', '/api/skills'], ['PUT', '/api/resume/skills']]);
    assert.deepEqual(JSON.parse(backend.requests[1].body), { add: ['Kubernetes'], remove: ['Java'] });
    assert.equal((await fetch(`${base}/api/resume/skills`)).status, 404, 'GET is not allowlisted');
  }));

test('title suggestions: GET /api/titles is forwarded with its query; other methods are not', () =>
  withServer(async (base, backend) => {
    const res = await fetch(`${base}/api/titles?q=back%20end&limit=5`);
    assert.equal(res.status, 200);
    assert.deepEqual(backend.requests.map((r) => [r.method, r.url]), [['GET', '/api/titles?q=back%20end&limit=5']]);
    const post = await fetch(`${base}/api/titles`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: '{}' });
    assert.equal(post.status, 404, 'POST is not allowlisted');
    assert.equal(backend.requests.length, 1);
  }));

test('search filters pass through to the backend in the query string', () =>
  withServer(async (base, backend) => {
    const res = await fetch(`${base}/api/boards/search?sources=remotive&remote=full&salary=listed&level=senior,staff&exclude=Acme%2CGlobex`);
    assert.equal(res.status, 200);
    const forwarded = new URL(backend.requests[0].url, 'http://x').searchParams;
    assert.equal(forwarded.get('remote'), 'full');
    assert.equal(forwarded.get('level'), 'senior,staff');
    assert.equal(forwarded.get('exclude'), 'Acme,Globex');
  }));

test('a resume upload may be up to 14 MB (a 10 MB file); every other route keeps the 10 kB limit', () =>
  withServer(async (base, backend) => {
    const json = { 'Content-Type': 'application/json', Origin: base };
    const body = (n) => JSON.stringify({ filename: 'cv.docx', contentBase64: 'A'.repeat(n) });
    const tenMbFile = Math.ceil((10 * 1024 * 1024 * 4) / 3);
    const ok = await fetch(`${base}/api/resume`, { method: 'PUT', headers: json, body: body(tenMbFile) });
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(backend.requests[0].body).contentBase64.length, tenMbFile, 'forwarded intact');

    const big = await fetch(`${base}/api/resume`, { method: 'PUT', headers: json, body: body(14 * 1024 * 1024) });
    assert.equal(big.status, 413);
    assert.deepEqual(await big.json(), { error: 'Request body too large' });
    const clear = await fetch(`${base}/api/cache/clear`, { method: 'POST', headers: json, body: JSON.stringify({ pad: 'x'.repeat(11 * 1024) }) });
    assert.equal(clear.status, 413);
    assert.equal(backend.requests.length, 1, 'oversized bodies never reach the backend');
  }));

test('only allowlisted API routes are forwarded', () =>
  withServer(async (base, backend) => {
    for (const p of ['/api/jobs', '/api/searches', '/api/cache']) {
      assert.equal((await fetch(`${base}${p}`)).status, 404, p);
    }
    // Raw request: fetch() would normalize "../" (even "%2e%2e") before sending.
    const { port } = new URL(base);
    const traversal = await new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: '/api/boards/%2e%2e/%2e%2e/healthz' }, (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', reject);
    });
    assert.equal(traversal, 404, 'path traversal is not forwarded');
    assert.equal((await fetch(`${base}/api/cache/clear`)).status, 404, 'GET does not clear');
    assert.equal(backend.requests.length, 0);
  }));

test('a backend that is down returns a generic 502', () =>
  withServer(
    async (base) => {
      const res = await fetch(`${base}/api/boards`);
      assert.equal(res.status, 502);
      assert.match((await res.json()).error, /job search service is unavailable/);
    },
    { backendUrl: 'http://127.0.0.1:1' }
  ));

test('pages are served without .html extensions; the LinkedIn tab is gone', () =>
  withServer(async (base) => {
    for (const p of ['/', '/about', '/resume']) assert.equal((await fetch(`${base}${p}`)).status, 200, p);
    assert.equal((await fetch(`${base}/linkedin`)).status, 404);
  }));

test('the Job Boards page loads more on demand instead of paging through a capped total', () =>
  withServer(async (base) => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /id="load-more"/);
    assert.doesNotMatch(html, /class="pager"|15 public job boards/);
    const js = await (await fetch(`${base}/js/boards.js`)).text();
    assert.match(js, /hasMore/);
    assert.doesNotMatch(js, /body\.pages/);
  }));

/** Renders one job through public/js/resultsView.js with a minimal fake DOM; returns the detail panel's links. */
function renderJobLinks(job, applyOf) {
  const node = (tag) => ({
    tag, attrs: {}, childNodes: [], hidden: false, listeners: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    append(...c) { this.childNodes.push(...c); },
    replaceChildren(...c) { this.childNodes = c; },
    addEventListener(e, f) { this.listeners[e] = f; },
    querySelectorAll() { return []; },
    set textContent(v) { this.text = v; },
  });
  const body = { classList: { add() {}, remove() {}, contains: () => false } };
  const sandbox = { document: { body, createElement: node, createTextNode: (t) => ({ text: t }) }, URL, matchMedia: () => ({ matches: false }) };
  sandbox.window = sandbox;
  for (const file of ['common.js', 'detailSheet.js', 'resultsView.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  }
  const { isHttpsUrl } = sandbox.window.JobUI;
  const createResultsView = sandbox.window.JobResultsView.create;
  const list = node('ul');
  const detail = node('div');
  createResultsView({
    list, detail, metaOf: () => '', detailRows: () => [],
    linkOf: (j) => (isHttpsUrl(j.url) ? { href: j.url, label: `View on ${j.sourceName}` } : null),
    applyOf: applyOf(isHttpsUrl),
  }).render([job]);
  list.childNodes[0].childNodes[0].listeners.click();
  const head = detail.childNodes[0];
  assert.equal(head.attrs.class, 'detail-head', 'title and actions sit in the pinned header');
  const actions = head.childNodes.find((c) => c.attrs && c.attrs.class === 'actions');
  return actions ? actions.childNodes.map((a) => ({ ...a.attrs, text: a.text })) : [];
}

test('the job detail shows an Apply button next to the required "View on" link', () => {
  const applyOf = (isHttpsUrl) => (j) => (isHttpsUrl(j.applyUrl) ? { href: j.applyUrl, label: 'Apply' } : null);
  const [apply, view] = renderJobLinks(FAKE_JOB, applyOf);
  assert.deepEqual(apply, { class: 'button-link apply', href: FAKE_JOB.applyUrl, target: '_blank', rel: 'noopener', text: 'Apply' });
  assert.equal(view.text, 'View on Remotive');
  assert.equal(view.href, FAKE_JOB.url);
  // Same URL: Apply still shows. Non-https applyUrl: no Apply, View stays.
  assert.equal(renderJobLinks({ ...FAKE_JOB, applyUrl: FAKE_JOB.url }, applyOf).length, 2);
  const unsafe = renderJobLinks({ ...FAKE_JOB, applyUrl: 'javascript:alert(1)' }, applyOf);
  assert.deepEqual(unsafe.map((a) => a.text), ['View on Remotive']);
  assert.equal(unsafe[0].class, 'button-link', 'without Apply, "View on" is the primary button');
  assert.equal(view.class, 'button-link secondary', 'with Apply, "View on" is secondary');
});

test('jobCards.js wires applyUrl through isHttpsUrl', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/js/jobCards.js'), 'utf8');
  assert.match(src, /isHttpsUrl\(job\.applyUrl\)/);
});

test('BACKEND_URL must be on this machine', () => {
  assert.equal(loopbackUrl('', 'http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(loopbackUrl('http://localhost:9000/x', ''), 'http://localhost:9000');
  assert.throws(() => loopbackUrl('http://example.com:8080', ''), /127\.0\.0\.1 or localhost/);
  assert.throws(() => loopbackUrl('file:///etc/passwd', ''), /http\(s\)/);
});
