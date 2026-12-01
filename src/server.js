'use strict';

const { config } = require('./config');
const { createApp } = require('./app');
const { createJobStore } = require('./jobStore');

const app = createApp({ store: createJobStore(config.dataFile) });

app.listen(config.port, config.host, () => {
  console.log(`LinkedIn Jobs Viewer running at http://${config.host}:${config.port}`);
  if (config.host !== '127.0.0.1' && config.host !== 'localhost') {
    console.warn('WARNING: server is not bound to localhost; your job data is reachable from the network.');
  }
});
