'use strict';

// HTTP helper for the live suite: talks to a running web app (local or deployed) and nothing else.
//   LIVE_BASE_URL   required; the suite skips without it
//   LIVE_ID_TOKEN   optional; sent as "Authorization: Bearer" (Cloud Run IAM)
//   LIVE_HOST       optional; the Host header, when the URL's own host is not one the app allows
//   LIVE_ORIGIN     optional; the Origin for state-changing calls (default: the app's own origin on
//                   localhost, else the tunnel origin the deployed app allows)

const http = require('node:http');
const https = require('node:https');

const BASE = (process.env.LIVE_BASE_URL || '').replace(/\/+$/, '');
const enabled = BASE !== '';

function allowedOrigin() {
  if (process.env.LIVE_ORIGIN) return process.env.LIVE_ORIGIN;
  const url = new URL(BASE);
  return ['127.0.0.1', 'localhost'].includes(url.hostname) ? url.origin : 'http://localhost:3100';
}

/** One request; headers override the defaults. Resolves { status, headers, text, json() }. */
function call(method, path, { headers = {}, body, timeout = 120_000 } = {}) {
  const url = new URL(BASE + path);
  const all = {
    ...(process.env.LIVE_ID_TOKEN ? { authorization: `Bearer ${process.env.LIVE_ID_TOKEN}` } : {}),
    ...(process.env.LIVE_HOST ? { host: process.env.LIVE_HOST } : {}),
    ...headers,
  };
  if (body !== undefined) all['content-length'] = Buffer.byteLength(body);
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).request(url, { method, headers: all, timeout }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) });
      });
    });
    req.on('timeout', () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.on('error', reject);
    req.end(body);
  });
}

const get = (path) => call('GET', path);

/** A same-origin JSON call, as the page makes it. */
const send = (method, path, payload, { origin = allowedOrigin(), timeout } = {}) =>
  call(method, path, {
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(payload ?? {}),
    timeout,
  });

module.exports = { enabled, call, get, send };
