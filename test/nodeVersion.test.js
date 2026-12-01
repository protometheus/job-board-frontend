'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { assertSupportedNode, REQUIRED_MAJOR } = require('../src/nodeVersion');

test('accepts Node 24.x and rejects other majors', () => {
  assert.doesNotThrow(() => assertSupportedNode('24.0.0'));
  assert.doesNotThrow(() => assertSupportedNode('24.23.0'));
  for (const v of ['22.13.0', '23.0.0', '25.0.0', '26.14.0']) {
    assert.throws(() => assertSupportedNode(v), /requires Node 24\.x/, v);
  }
});

test('the test run itself is on Node 24', () => {
  assert.equal(Number(process.versions.node.split('.')[0]), REQUIRED_MAJOR);
});

test('.nvmrc, package.json engines and CI agree on Node 24', () => {
  const root = path.join(__dirname, '..');
  assert.equal(fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim(), String(REQUIRED_MAJOR));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.engines.node, `${REQUIRED_MAJOR}.x`);
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/tests.yml'), 'utf8');
  assert.match(workflow, /node-version-file: \.nvmrc/);
  assert.doesNotMatch(workflow, /\b22\.x\b/);
});
