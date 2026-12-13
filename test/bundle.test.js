'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { bundleDir } = require('../scripts/bundle');
const { createApp } = require('../src/app');

const PUBLIC = path.join(__dirname, '..', 'public');

test('bundling joins each page\'s scripts in load order under one hashed file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-'));
  fs.cpSync(PUBLIC, dir, { recursive: true });
  const before = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const order = [...before.matchAll(/\/js\/([\w.-]+\.js)/g)].map((m) => m[1]);
  const bundles = bundleDir(dir);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(bundles['index.html'], /^bundle\.[0-9a-f]{10}\.js$/);
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]), [`/js/${bundles['index.html']}`]);
  const code = fs.readFileSync(path.join(dir, 'js', bundles['index.html']), 'utf8');
  const positions = order.map((n) => code.indexOf(fs.readFileSync(path.join(PUBLIC, 'js', n), 'utf8').trim().slice(0, 200)));
  assert.ok(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1])));
  assert.doesNotThrow(() => new Function(code));
  assert.equal(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'), before);
  fs.rmSync(dir, { recursive: true });
});

test('hashed bundles are cached for a year; other files are not', async () => {
  const file = path.join(PUBLIC, 'js', 'bundle.0123456789.js');
  fs.writeFileSync(file, '// test\n');
  const server = http.createServer(createApp({ backendUrl: 'http://127.0.0.1:1', port: 0 }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  server.removeAllListeners('request');
  server.on('request', createApp({ backendUrl: 'http://127.0.0.1:1', port }));
  try {
    const get = (p) => fetch(`http://127.0.0.1:${port}${p}`);
    const hashed = await get('/js/bundle.0123456789.js');
    assert.match(hashed.headers.get('cache-control'), /max-age=31536000, immutable/);
    assert.match(hashed.headers.get('content-security-policy'), /script-src 'self'/);
    assert.doesNotMatch((await get('/js/common.js')).headers.get('cache-control'), /immutable/);
  } finally {
    fs.rmSync(file);
    server.close();
  }
});

test('every page carries the credits footer and the About page covers privacy', () => {
  for (const page of ['index', 'resume', 'about']) {
    const html = fs.readFileSync(path.join(PUBLIC, `${page}.html`), 'utf8');
    const footer = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
    assert.match(footer, /remoteok\.com/);
    assert.match(footer, /href="\/about"/);
  }
  assert.match(fs.readFileSync(path.join(PUBLIC, 'about.html'), 'utf8'), /never stored/);
});
