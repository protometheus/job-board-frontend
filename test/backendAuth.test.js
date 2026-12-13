'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createIdTokenProvider } = require('../src/backendAuth');
const { backendOrigin, invokerAccount } = require('../src/config');
const { createApp } = require('../src/app');

const SA = 'job-board-invoker@proj-1.iam.gserviceaccount.com';
const RUN = 'https://job-board-backend-123456.us-central1.run.app';

test('the ID token is cached, shared by concurrent callers, and refreshed before it expires', async () => {
  let calls = 0;
  let clock = 0;
  const get = createIdTokenProvider({
    audience: RUN, serviceAccount: SA, now: () => clock,
    fetchIdToken: async (aud, sa) => { calls++; assert.equal(aud, RUN); assert.equal(sa, SA); return `t${calls}`; },
  });
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, { authorization: 'Bearer t1' });
  assert.deepEqual(b, a);
  assert.equal(calls, 1);
  clock = 30 * 60 * 1000;
  assert.equal((await get()).authorization, 'Bearer t1');
  clock = 51 * 60 * 1000;
  assert.equal((await get()).authorization, 'Bearer t2');
});

test('a failed token fetch is not cached', async () => {
  let fail = true;
  const get = createIdTokenProvider({ audience: RUN, serviceAccount: SA, fetchIdToken: async () => { if (fail) throw new Error('no creds'); return 'ok'; } });
  await assert.rejects(get(), /no creds/);
  fail = false;
  assert.equal((await get()).authorization, 'Bearer ok');
});

test('BACKEND_URL may be loopback or a private run.app service, nothing else', () => {
  assert.equal(backendOrigin(RUN + '/x', ''), RUN);
  assert.equal(backendOrigin('', 'http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.throws(() => backendOrigin('http://job-board-backend-1.us-central1.run.app', ''), /127\.0\.0\.1 or localhost/);
  assert.throws(() => backendOrigin('https://evil.example.com', ''), /127\.0\.0\.1 or localhost/);
  assert.throws(() => backendOrigin('https://run.app.evil.com', ''), /127\.0\.0\.1 or localhost/);
});

test('the invoker account is required for a remote backend and ignored locally', () => {
  assert.equal(invokerAccount('http://127.0.0.1:8080', ''), null);
  assert.equal(invokerAccount(RUN, SA), SA);
  assert.throws(() => invokerAccount(RUN, ''), /BACKEND_INVOKER_SA/);
  assert.throws(() => invokerAccount(RUN, 'someone@gmail.com'), /BACKEND_INVOKER_SA/);
});

test('the proxy adds the ID token and never forwards the client\'s Authorization', async () => {
  const seen = [];
  const backend = http.createServer((req, res) => { seen.push(req.headers); res.setHeader('content-type', 'application/json'); res.end('{}'); });
  await new Promise((r) => backend.listen(0, '127.0.0.1', r));
  const web = http.createServer();
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const { port } = web.address();
  web.on('request', createApp({
    backendUrl: `http://127.0.0.1:${backend.address().port}`, port,
    getAuthHeaders: async () => ({ authorization: 'Bearer minted' }),
  }));
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/boards`, { headers: { authorization: 'Bearer attacker' } });
    assert.equal(res.status, 200);
    assert.equal(seen[0].authorization, 'Bearer minted');
  } finally {
    web.close();
    backend.close();
  }
});

test('a token failure returns the generic 502', async () => {
  const web = http.createServer();
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const { port } = web.address();
  web.on('request', createApp({ backendUrl: RUN, port, getAuthHeaders: async () => { throw new Error('secret detail'); } }));
  const origError = console.error;
  console.error = () => {};
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/boards`);
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /secret detail/);
  } finally {
    console.error = origError;
    web.close();
  }
});
