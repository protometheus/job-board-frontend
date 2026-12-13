'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createApp } = require('../src/app');
const { parseInvites, COOKIE } = require('../src/invites');
const { inviteSettings } = require('../src/config');

const OWNER_TOKEN = 'owner-token-aaaaaaaaaaaaaaaaaaaaaaaa';
const GUEST_TOKEN = 'guest-token-bbbbbbbbbbbbbbbbbbbbbbbb';
const SECRET = 's'.repeat(32);

async function withGatedApp(fn) {
  const hits = [];
  const backend = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    res.setHeader('Content-Type', 'application/json');
    res.end('{"ok":true}');
  });
  await new Promise((r) => backend.listen(0, '127.0.0.1', r));
  const server = http.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const invites = { list: parseInvites(`me:${OWNER_TOKEN},guest:${GUEST_TOKEN}`), owner: 'me', secret: SECRET };
  server.on('request', createApp({ backendUrl: `http://127.0.0.1:${backend.address().port}`, port, invites }));
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base, hits);
  } finally {
    server.close();
    backend.close();
  }
}

const noRedirect = { redirect: 'manual' };
async function login(base, token) {
  const res = await fetch(`${base}/?invite=${token}`, noRedirect);
  return { res, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}

test('without an invite or cookie everything is a 404 and nothing reaches the backend', async () => {
  await withGatedApp(async (base, hits) => {
    for (const p of ['/', '/api/boards', '/resume.html']) assert.equal((await fetch(base + p)).status, 404);
    assert.equal((await fetch(`${base}/?invite=wrong-wrong-wrong-wrong-wrong`)).status, 404);
    assert.deepEqual(hits, []);
  });
});

test('/healthz stays open', async () => {
  await withGatedApp(async (base) => assert.equal((await fetch(`${base}/healthz`)).status, 200));
});

test('a valid link sets an HttpOnly cookie and redirects without the token', async () => {
  await withGatedApp(async (base) => {
    const { res, cookie } = await login(base, GUEST_TOKEN);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/');
    assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    assert.ok(cookie.startsWith(`${COOKIE}=guest.`));
    assert.equal((await fetch(`${base}/`, { headers: { cookie } })).status, 200);
  });
});

test('the redirect after a valid link never leaves the site', async () => {
  await withGatedApp(async (base) => {
    const res = await fetch(`${base}//evil.example/path?invite=${GUEST_TOKEN}`, noRedirect);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/evil.example/path');
  });
});

test('a forged or tampered cookie is refused', async () => {
  await withGatedApp(async (base) => {
    const { cookie } = await login(base, GUEST_TOKEN);
    for (const bad of [`${COOKIE}=me.${cookie.split('.')[1]}`, `${COOKIE}=guest.AAAA`, `${COOKIE}=guest`, `${COOKIE}=nobody.x`]) {
      assert.equal((await fetch(`${base}/`, { headers: { cookie: bad } })).status, 404);
    }
  });
});

test('guests search jobs but cannot touch the resume or the cache', async () => {
  await withGatedApp(async (base, hits) => {
    const { cookie } = await login(base, GUEST_TOKEN);
    const headers = { cookie, origin: base, 'content-type': 'application/json' };
    assert.equal((await fetch(`${base}/api/boards`, { headers })).status, 200);
    assert.equal((await fetch(`${base}/api/resume`, { headers })).status, 404);
    const before = hits.length;
    for (const [method, p] of [['PUT', '/api/resume'], ['DELETE', '/api/resume'], ['PUT', '/api/resume/skills'], ['POST', '/api/cache/clear']]) {
      assert.equal((await fetch(base + p, { method, headers, body: '{}' })).status, 403, `${method} ${p}`);
    }
    assert.equal(hits.length, before);
  });
});

test('the owner reaches the resume routes', async () => {
  await withGatedApp(async (base, hits) => {
    const { cookie } = await login(base, OWNER_TOKEN);
    assert.equal((await fetch(`${base}/api/resume`, { headers: { cookie } })).status, 200);
    assert.ok(hits.includes('GET /api/resume'));
  });
});

test('parseInvites and inviteSettings reject weak or inconsistent settings', () => {
  assert.throws(() => parseInvites('bad'), /name:token/);
  assert.throws(() => parseInvites('a:short'), /name:token/);
  assert.equal(inviteSettings({}), null);
  const env = { INVITES: `me:${OWNER_TOKEN}`, INVITE_OWNER: 'me', INVITE_SECRET: SECRET };
  assert.equal(inviteSettings(env).owner, 'me');
  assert.throws(() => inviteSettings({ ...env, INVITE_OWNER: 'x' }), /INVITE_OWNER/);
  assert.throws(() => inviteSettings({ ...env, INVITE_SECRET: 'short' }), /INVITE_SECRET/);
});
