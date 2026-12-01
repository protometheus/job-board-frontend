'use strict';

/**
 * Guards against other websites driving this local app.
 *
 * - Host check: blocks DNS-rebinding, where a malicious site points its own
 *   hostname at 127.0.0.1 so the browser treats our server as "same origin".
 * - Origin check on state-changing requests: blocks cross-site form/fetch
 *   posts (CSRF) that would otherwise start LinkedIn scrapes on your account.
 */
function createLocalOnlyGuard({ port }) {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const allowedOrigins = new Set([...allowedHosts].map((h) => `http://${h}`));

  return function localOnly(req, res, next) {
    if (!allowedHosts.has(String(req.headers.host || '').toLowerCase())) {
      return res.status(403).json({ error: 'Forbidden host' });
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      if (!origin || !allowedOrigins.has(origin.toLowerCase())) {
        return res.status(403).json({ error: 'Forbidden origin' });
      }
    }
    return next();
  };
}

module.exports = { createLocalOnlyGuard };
