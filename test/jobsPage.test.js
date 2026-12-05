'use strict';

// Pure helpers behind the Job Boards tab: filters, keyboard order, skill gaps.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; }, set textContent(v) { this.text = v; } });
  const sandbox = { document: { createElement: node, createElementNS: (_n, t) => node(t), createTextNode: (t) => ({ text: t }), addEventListener() {} }, URL, URLSearchParams };
  sandbox.window = sandbox;
  for (const file of ['common.js', ...files]) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  return sandbox.window;
}

test('filters become query parameters only when on', () => {
  const { JobFilters } = load('filters.js');
  const none = { remote: 'any', salary: 'any', level: '', exclude: '' };
  assert.deepEqual(plain(JobFilters.params(none)), {});
  const on = { remote: 'full', salary: 'listed', level: 'senior,bogus,staff', exclude: ' Acme, acme ,Globex,, ' };
  assert.deepEqual(plain(JobFilters.params(on)), { remote: 'full', salary: 'listed', level: 'senior,staff', exclude: 'Acme,Globex' });
});

test('each active filter has a chip that removes only itself', () => {
  const { JobFilters } = load('filters.js');
  const s = { remote: 'full', salary: 'any', level: 'junior,senior', exclude: 'Acme, Globex' };
  const chips = plain(JobFilters.active(s));
  assert.deepEqual(chips.map(([label]) => label), ['Fully remote', 'Junior level', 'Senior level', 'Not Acme', 'Not Globex']);
  assert.equal(chips[1][1].level, 'senior');
  assert.equal(chips[3][1].exclude, 'Globex');
  assert.equal(chips[0][1].remote, 'any');
  assert.equal(JobFilters.companies(Array.from({ length: 25 }, (_, i) => `Co${i}`).join(',')).length, 20, 'capped like the backend');
});

test('keyboard j/k move through the list and stop at its ends', () => {
  const { JobKeyboard } = load('keyboard.js');
  const jobs = ['a', 'b', 'c'];
  assert.equal(JobKeyboard.neighbor(jobs, null, 1), 'a', 'nothing open: start at the top');
  assert.equal(JobKeyboard.neighbor(jobs, 'a', 1), 'b');
  assert.equal(JobKeyboard.neighbor(jobs, 'c', 1), 'c');
  assert.equal(JobKeyboard.neighbor(jobs, 'a', -1), 'a');
  assert.equal(JobKeyboard.neighbor([], null, 1), null);
});

test('skill gaps count each job once and rank by how many jobs miss a skill', () => {
  const { JobSkillGaps } = load('skillGaps.js');
  const job = (missing) => ({ match: { missing } });
  const { top, scored } = plain(JobSkillGaps.tally([job(['Kubernetes', 'AWS']), job(['Kubernetes', 'Kubernetes']), job(['AWS']), { match: null }, job([])]));
  assert.equal(scored, 4);
  assert.deepEqual(top, [{ name: 'AWS', count: 2 }, { name: 'Kubernetes', count: 2 }]);
});
