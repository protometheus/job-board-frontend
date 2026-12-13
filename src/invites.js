'use strict';

const crypto = require('crypto');

const COOKIE = 'jb_invite';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const NAME = /^[a-z0-9_-]{1,32}$/i;

/** "alice:token,bob:token" -> [{ name, token }]. Throws on a malformed entry. */
function parseInvites(value) {
  return (value || '').split(',').map((v) => v.trim()).filter(Boolean).map((entry) => {
    const i = entry.indexOf(':');
    const name = entry.slice(0, i);
    const token = entry.slice(i + 1);
    if (i < 0 || !NAME.test(name) || token.length < 24) {
      throw new Error('INVITES must be name:token pairs; names are letters, digits, _ or -, tokens at least 24 characters');
    }
    return { name, token };
  });
}

const digest = (value) => crypto.createHash('sha256').update(value).digest();
const sign = (secret, name) => crypto.createHmac('sha256', secret).update(name).digest('base64url');

function safeEqual(a, b) {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function readCookie(header, name) {
  const part = String(header || '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : '';
}

/**
 * A gate in front of the whole app for a deployment shared with a few people.
 * Each person has a secret link (?invite=<token>); the first visit trades it for a signed,
 * HttpOnly cookie and redirects to the same page without the token. Anyone else gets a 404.
 * Removing an invite from the list revokes that person on the next request.
 *
 * @param {{ invites: {name: string, token: string}[], secret: string }} options
 */
function createInviteGate({ invites, secret }) {
  const names = new Set(invites.map((i) => i.name));

  function invitee(req) {
    const [name, mac = ''] = readCookie(req.headers.cookie, COOKIE).split('.');
    if (!names.has(name) || !safeEqual(mac, sign(secret, name))) return null;
    return name;
  }

  function setCookie(req, res, name) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `${COOKIE}=${name}.${sign(secret, name)}; Path=/; Max-Age=${MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure}`);
  }

  return function inviteGate(req, res, next) {
    if (req.path === '/healthz') return next();
    const token = req.method === 'GET' && typeof req.query.invite === 'string' ? req.query.invite : '';
    const match = token && invites.find((i) => safeEqual(i.token, token));
    if (match) {
      setCookie(req, res, match.name);
      return res.redirect(303, req.path.replace(/^\/+/, '/'));
    }
    req.invitee = invitee(req);
    if (!req.invitee) return res.status(404).json({ error: 'Not found' });
    return next();
  };
}

/**
 * Mounted on /api after the gate: only the owner touches the saved resume or clears the cache.
 * Guests read "no resume", so the job search still works for them.
 */
function createOwnerOnly(owner) {
  return function ownerOnly(req, res, next) {
    if (req.invitee === owner) return next();
    if (req.path === '/resume' && req.method === 'GET') return res.status(404).json({ error: 'No resume uploaded' });
    if (req.path.startsWith('/resume') || req.path === '/cache/clear') return res.status(403).json({ error: 'Owner only' });
    return next();
  };
}

module.exports = { createInviteGate, createOwnerOnly, parseInvites, COOKIE };
