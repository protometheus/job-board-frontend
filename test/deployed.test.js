'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { fetchIdTokenFromMetadata } = require('../src/backendAuth');
const { createApp } = require('../src/app');

const RUN = 'https://job-board-backend-123456.us-central1.run.app';
const WEB_HOST = 'job-board-frontend-123456.us-central1.run.app';

test('the metadata ID token is requested for the backend audience with the Metadata-Flavor header', async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, headers: init.headers }; return new Response('tok.en\n'); };
  assert.equal(await fetchIdTokenFromMetadata(RUN, null, { fetchImpl, url: 'http://127.0.0.1:1/identity' }), 'tok.en');
  assert.equal(seen.url, `http://127.0.0.1:1/identity?audience=${encodeURIComponent(RUN)}`);
  assert.equal(seen.headers['Metadata-Flavor'], 'Google');
});

test('a metadata server error is thrown, not turned into a token', async () => {
  const fetchImpl = async () => new Response('nope', { status: 500 });
  await assert.rejects(fetchIdTokenFromMetadata(RUN, null, { fetchImpl }), /metadata server returned 500/);
});

function request(port, { method = 'GET', host, origin }) {
  const headers = { host };
  if (origin) headers.origin = origin;
  if (method !== 'GET') headers['content-type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/nope', method, headers }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end(method === 'GET' ? undefined : '{}');
  });
}

test('the guard accepts only the configured extra hosts and origins', async () => {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  server.on('request', createApp({
    backendUrl: 'http://127.0.0.1:1', port,
    extraHosts: [WEB_HOST, 'localhost:3100'], extraOrigins: ['http://localhost:3100'],
  }));
  try {
    assert.equal(await request(port, { host: WEB_HOST }), 404);
    assert.equal(await request(port, { host: 'localhost:3100' }), 404);
    assert.equal(await request(port, { host: 'evil.example.com' }), 403);
    assert.equal(await request(port, { method: 'POST', host: 'localhost:3100', origin: 'http://localhost:3100' }), 404);
    assert.equal(await request(port, { method: 'POST', host: 'localhost:3100', origin: 'http://evil.example.com' }), 403);
    assert.equal(await request(port, { method: 'POST', host: WEB_HOST }), 403);
  } finally {
    server.close();
  }
});
