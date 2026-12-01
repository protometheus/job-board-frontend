'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Tiny SQLite-backed memo cache (key → JSON value with an expiry).
 *
 * All SQL lives in this file and uses prepared statements with bound
 * parameters, never string concatenation.
 *
 * @param {string} dbPath file path, or ':memory:' for tests
 * @param {{ now?: () => number }} [opts] injectable clock for tests
 */
function createCache(dbPath, { now = Date.now } = {}) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') fs.chmodSync(dbPath, 0o600);

  db.exec(`
    CREATE TABLE IF NOT EXISTS cache (
      key        TEXT PRIMARY KEY,
      value      TEXT    NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS cache_expires_at ON cache (expires_at);
  `);

  const selectStmt = db.prepare('SELECT value, created_at FROM cache WHERE key = ? AND expires_at > ?');
  const upsertStmt = db.prepare(
    `INSERT INTO cache (key, value, created_at, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at, expires_at = excluded.expires_at`
  );
  const purgeStmt = db.prepare('DELETE FROM cache WHERE expires_at <= ?');
  const clearStmt = db.prepare('DELETE FROM cache');

  const inFlight = new Map();

  /** @returns {{ value: any, createdAt: number } | null} */
  function get(key) {
    const row = selectStmt.get(key, now());
    return row ? { value: JSON.parse(row.value), createdAt: row.created_at } : null;
  }

  function set(key, value, ttlMs) {
    const t = now();
    upsertStmt.run(key, JSON.stringify(value), t, t + ttlMs);
  }

  /**
   * Return the cached value for `key`, or compute it with `fn`, store it for
   * `ttlMs`, and return it. Concurrent calls for the same key share one `fn` call.
   * Failures are not cached.
   * @returns {Promise<{ value: any, cached: boolean, createdAt: number }>}
   */
  async function memoize(key, ttlMs, fn) {
    const hit = get(key);
    if (hit) return { ...hit, cached: true };
    if (inFlight.has(key)) return inFlight.get(key);

    const pending = (async () => {
      const value = await fn();
      set(key, value, ttlMs);
      return { value, cached: false, createdAt: now() };
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
    return pending;
  }

  function purgeExpired() {
    return purgeStmt.run(now()).changes;
  }

  /**
   * Remove every cached entry. Fetches already in flight are dropped from the
   * shared-promise map too, so callers after a clear always fetch fresh data.
   * @returns {number} rows deleted
   */
  function clear() {
    inFlight.clear();
    return Number(clearStmt.run().changes);
  }

  return { get, set, memoize, purgeExpired, clear, close: () => db.close() };
}

module.exports = { createCache };
