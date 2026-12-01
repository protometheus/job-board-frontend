'use strict';

/**
 * The only way board providers make network requests.
 *
 * - Host allowlist: providers call fixed URLs; anything else is refused
 *   (defense against SSRF if a URL ever becomes user-influenced).
 * - Timeout and response-size cap so a slow or huge response can't hang or
 *   exhaust the server.
 * - Generic User-Agent: never send personal details to third parties.
 */

const ALLOWED_HOSTS = new Set([
  'remotive.com',
  'remoteok.com',
  'himalayas.app',
  'jobicy.com',
  'weworkremotely.com',
  'www.workingnomads.com',
  'jobspresso.co',
  'hn.algolia.com',
  'www.realworkfromanywhere.com',
  'remotefirstjobs.com',
  'nodesk.co',
  'remotewoman.com',
  'larajobs.com',
  'cryptocurrencyjobs.co',
  'dribbble.com',
]);

const USER_AGENT = 'job-board-viewer/0.1 (personal, local use)';

async function fetchText(url, { timeoutMs = 15_000, maxBytes = 5 * 1024 * 1024, accept = '*/*' } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error(`Refusing to fetch non-allowlisted URL host: ${parsed.hostname}`);
  }

  const res = await fetch(parsed, {
    headers: { 'User-Agent': USER_AGENT, Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${parsed.hostname}`);

  const declared = Number(res.headers.get('content-length'));
  if (declared > maxBytes) throw new Error(`Response from ${parsed.hostname} too large`);

  // Stream with a hard cap, since content-length may be absent or wrong.
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > maxBytes) throw new Error(`Response from ${parsed.hostname} too large`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchJson(url, opts = {}) {
  return JSON.parse(await fetchText(url, { ...opts, accept: 'application/json' }));
}

module.exports = { fetchJson, fetchText, ALLOWED_HOSTS };
