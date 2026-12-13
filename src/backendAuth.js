'use strict';

const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const TOKEN_LIFETIME_MS = 55 * 60 * 1000;

/**
 * Authorization headers for the private Cloud Run backend. Your own Google
 * credentials (gcloud auth application-default login) impersonate the invoker
 * service account, which holds roles/run.invoker, to mint an ID token whose
 * audience is the service URL. No key files are involved.
 *
 * The token is cached until shortly before it expires, and concurrent callers
 * share one request.
 *
 * @param {{ audience: string, serviceAccount: string,
 *   fetchIdToken?: (audience: string, serviceAccount: string) => Promise<string>, now?: () => number }} deps
 */
function createIdTokenProvider({ audience, serviceAccount, fetchIdToken = fetchIdTokenFromGoogle, now = Date.now }) {
  let cached = null;
  let pending = null;

  async function refresh() {
    const token = await fetchIdToken(audience, serviceAccount);
    cached = { token, expiresAt: now() + TOKEN_LIFETIME_MS };
    return token;
  }

  return async function getAuthHeaders() {
    if (!cached || now() >= cached.expiresAt - REFRESH_MARGIN_MS) {
      pending ??= refresh().finally(() => { pending = null; });
      await pending;
    }
    return { authorization: `Bearer ${cached.token}` };
  };
}

async function fetchIdTokenFromGoogle(audience, serviceAccount) {
  // Loaded only for a remote backend, so a local setup never needs the library.
  const { GoogleAuth, Impersonated } = require('google-auth-library');
  const sourceClient = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getClient();
  const impersonated = new Impersonated({ sourceClient, targetPrincipal: serviceAccount, targetScopes: ['https://www.googleapis.com/auth/cloud-platform'], lifetime: 3600 });
  return impersonated.fetchIdToken(audience, { includeEmail: true });
}

module.exports = { createIdTokenProvider };
