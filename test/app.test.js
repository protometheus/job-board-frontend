'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createApp } = require('../src/app');
const { loopbackUrl } = require('../src/config');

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
      res.end(JSON.stringify(status === 400 ? { error: 'sort must be one of: …' } : { ok: true, path: req.url }));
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
    assert.deepEqual(await (await fetch(`${base}/api/boards`)).json(), { ok: true, path: '/api/boards' });
    const qs = 'q=%20go%20&location=USA&sources=remotive,jobicy&sort=newest&page=3&maxAge=7';
    const res = await fetch(`${base}/api/boards/search?${qs}`);
    assert.equal(res.status, 200);
    assert.equal(backend.requests[1].url, `/api/boards/search?${qs}`);
    assert.equal(backend.requests[1].headers.host, new URL(backend.url).host, 'Host is the backend, not the browser');
  }));

test('GET /api/status is forwarded; other methods are not', () =>
  withServer(async (base, backend) => {
    const res = await fetch(`${base}/api/status`);
    assert.equal(res.status, 200);
    assert.equal(backend.requests[0].url, '/api/status');
    const post = await fetch(`${base}/api/status`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: '{}' });
    assert.equal(post.status, 404);
    assert.equal(backend.requests.length, 1);
  }));

test('a backend 503 (status "down") passes through for the Status page', async () => {
  const down = http.createServer((_req, res) => {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'down', boards: [] }));
  });
  await new Promise((resolve) => down.listen(0, '127.0.0.1', resolve));
  try {
    await withServer(
      async (base) => {
        const res = await fetch(`${base}/api/status`);
        assert.equal(res.status, 503);
        assert.equal((await res.json()).status, 'down');
      },
      { backendUrl: `http://127.0.0.1:${down.address().port}` }
    );
  } finally {
    down.close();
  }
});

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
    for (const p of ['/', '/about', '/status']) assert.equal((await fetch(`${base}${p}`)).status, 200, p);
    assert.equal((await fetch(`${base}/linkedin`)).status, 404);
  }));

test('BACKEND_URL must be on this machine', () => {
  assert.equal(loopbackUrl('', 'http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.equal(loopbackUrl('http://localhost:9000/x', ''), 'http://localhost:9000');
  assert.throws(() => loopbackUrl('http://example.com:8080', ''), /127\.0\.0\.1 or localhost/);
  assert.throws(() => loopbackUrl('file:///etc/passwd', ''), /http\(s\)/);
});
