'use strict';

const { config } = require('./config');
const { createApp } = require('./app');
const { createIdTokenProvider, fetchIdTokenFromMetadata } = require('./backendAuth');

const getAuthHeaders = tokenProvider();
const app = createApp({
  backendUrl: config.backendUrl,
  port: config.port,
  getAuthHeaders,
  extraHosts: config.allowedHosts,
  extraOrigins: config.allowedOrigins,
  invites: config.invites,
});

function tokenProvider() {
  if (config.useMetadataToken) {
    return createIdTokenProvider({ audience: config.backendUrl, fetchIdToken: fetchIdTokenFromMetadata });
  }
  if (config.backendInvokerSa) {
    return createIdTokenProvider({ audience: config.backendUrl, serviceAccount: config.backendInvokerSa });
  }
  return undefined;
}

app.listen(config.port, config.host, () => {
  console.log(`Job Board running at http://${config.host}:${config.port} (Job Boards API: ${config.backendUrl})`);
  if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
    console.warn('WARNING: server is not bound to localhost; your job data is reachable from the network.');
  }
});
