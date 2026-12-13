'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createApp } = require('../src/app');

const PUBLIC = path.join(__dirname, '..', 'public');
const PAGES = ['index', 'resume', 'about', '404'];

async function withApp(fn) {
  const server = http.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  server.on('request', createApp({ backendUrl: 'http://127.0.0.1:1', port }));
  try { await fn(`http://127.0.0.1:${port}`); } finally { server.close(); }
}

test('every page has description, social tags, theme colors, icon and manifest', () => {
  for (const name of PAGES) {
    const html = fs.readFileSync(path.join(PUBLIC, `${name}.html`), 'utf8');
    for (const needle of ['name="description"', 'property="og:title"', 'name="twitter:card"',
      'prefers-color-scheme: dark', 'rel="apple-touch-icon"', 'href="/site.webmanifest"']) {
      assert.ok(html.includes(needle), `${name}.html lacks ${needle}`);
    }
  }
});

test('404 page shares the site header and footer and links to Job Boards', () => {
  const html = fs.readFileSync(path.join(PUBLIC, '404.html'), 'utf8');
  assert.ok(html.includes('class="site-header"') && html.includes('class="site-footer"'));
  assert.ok(html.includes('<a href="/">Back to Job Boards</a>'));
});

test('manifest and icons are served', () =>
  withApp(async (base) => {
    const m = await fetch(`${base}/site.webmanifest`);
    assert.equal(m.status, 200);
    assert.match(m.headers.get('content-type'), /manifest\+json|application\/json/);
    const manifest = await m.json();
    assert.equal(manifest.start_url, '/');
    for (const icon of ['/apple-touch-icon.png', '/icon-512.png']) {
      const r = await fetch(`${base}${icon}`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), 'image/png');
    }
    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
    assert.ok((await missing.text()).includes('Back to Job Boards'));
  }));
