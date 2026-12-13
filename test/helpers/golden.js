'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'golden');

/** Compares text with test/golden/<name>; UPDATE_GOLDEN=1 rewrites the file instead of failing. */
function assertGolden(name, actual) {
  const file = path.join(DIR, name);
  const text = actual.endsWith('\n') ? actual : `${actual}\n`;
  if (process.env.UPDATE_GOLDEN === '1') {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, text);
    return;
  }
  assert.ok(fs.existsSync(file), `missing golden ${name}; run UPDATE_GOLDEN=1 npm test`);
  assert.equal(text, fs.readFileSync(file, 'utf8'), `${name} changed; review the diff, then run UPDATE_GOLDEN=1 npm test`);
}

/** Reads a recorded backend response from test/fixtures/backend. */
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'backend', name), 'utf8'));

module.exports = { assertGolden, fixture };
