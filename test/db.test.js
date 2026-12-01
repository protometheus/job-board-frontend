'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCache } = require('../src/db');

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('memoize caches values until they expire', async () => {
  const c = clock();
  const cache = createCache(':memory:', { now: c.now });
  let calls = 0;
  const fn = async () => ({ n: ++calls });

  assert.deepEqual((await cache.memoize('k', 1000, fn)).value, { n: 1 });
  const second = await cache.memoize('k', 1000, fn);
  assert.equal(second.cached, true);
  assert.deepEqual(second.value, { n: 1 });

  c.advance(1001);
  const third = await cache.memoize('k', 1000, fn);
  assert.equal(third.cached, false);
  assert.deepEqual(third.value, { n: 2 });
});

test('concurrent memoize calls share one computation', async () => {
  const cache = createCache(':memory:');
  let calls = 0;
  const fn = () => new Promise((r) => setTimeout(() => r(++calls), 10));
  const [a, b] = await Promise.all([cache.memoize('k', 1000, fn), cache.memoize('k', 1000, fn)]);
  assert.equal(calls, 1);
  assert.equal(a.value, b.value);
});

test('failures are not cached', async () => {
  const cache = createCache(':memory:');
  await assert.rejects(cache.memoize('k', 1000, async () => { throw new Error('nope'); }));
  assert.equal((await cache.memoize('k', 1000, async () => 'ok')).value, 'ok');
});

test('keys are bound parameters (no SQL injection)', async () => {
  const cache = createCache(':memory:');
  const evil = "x'); DROP TABLE cache; --";
  cache.set(evil, { safe: true }, 1000);
  assert.deepEqual(cache.get(evil).value, { safe: true });
  cache.set('other', 1, 1000);
  assert.equal(cache.get('other').value, 1);
});

test('clear removes every entry and forces a fresh fetch', async () => {
  const cache = createCache(':memory:');
  let calls = 0;
  const fn = async () => ++calls;
  await cache.memoize('a', 60_000, fn);
  cache.set('b', 2, 60_000);
  assert.equal(cache.clear(), 2);
  assert.equal(cache.get('b'), null);
  assert.equal((await cache.memoize('a', 60_000, fn)).cached, false);
  assert.equal(calls, 2);
});

test('purgeExpired removes only expired rows', () => {
  const c = clock();
  const cache = createCache(':memory:', { now: c.now });
  cache.set('short', 1, 100);
  cache.set('long', 2, 10_000);
  c.advance(500);
  assert.equal(cache.purgeExpired(), 1);
  assert.equal(cache.get('long').value, 2);
});
