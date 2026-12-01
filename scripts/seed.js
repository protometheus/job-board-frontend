'use strict';

// Load fake sample jobs so the UI can be tried without scraping.
const { config } = require('../src/config');
const { createJobStore } = require('../src/jobStore');
const sample = require('../data/sample-jobs.json');

const result = createJobStore(config.dataFile).upsertMany(sample);
console.log(`Seeded sample data: added ${result.added}, updated ${result.updated}, total ${result.total}.`);
