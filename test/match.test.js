'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/** Minimal fake DOM node: enough for common.js to build elements and SVG. */
function node(tag) {
  return {
    tag, attrs: {}, childNodes: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    append(...c) { this.childNodes.push(...c); },
    set textContent(v) { this.text = v; },
  };
}

/** Copies a value out of the sandbox: its arrays and objects have another realm's prototypes. */
const plain = (v) => JSON.parse(JSON.stringify(v));

/** Loads common.js and match.js into a sandbox; fetchStatus is what GET /api/resume answers. */
function load(fetchStatus) {
  const sandbox = {
    document: { createElement: node, createElementNS: (_ns, tag) => node(tag), createTextNode: (t) => ({ text: t }) },
    URL,
    fetch: async () => ({ ok: fetchStatus === 200, status: fetchStatus }),
  };
  sandbox.window = sandbox;
  for (const file of ['common.js', 'match.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  }
  return sandbox.window;
}

test('match scores map to color bands; no score is its own band', () => {
  const { matchBand } = load(404).JobUI;
  const cases = [[100, 'strong'], [80, 'strong'], [79, 'good'], [60, 'good'], [59, 'fair'], [40, 'fair'], [39, 'low'], [0, 'low'], [null, 'none']];
  for (const [score, band] of cases) assert.equal(matchBand(score), band, String(score));
});

test('the match ring fills in proportion to the score and carries the tooltip', () => {
  const { matchIcon } = load(404).JobUI;
  const icon = matchIcon(50, 'Resume match 50/100');
  assert.equal(icon.attrs.class, 'match-icon match-fair');
  assert.equal(icon.attrs['data-tip'], 'Resume match 50/100');
  assert.equal(icon.attrs['aria-label'], 'Resume match 50/100');
  const [track, fill] = icon.childNodes[0].childNodes;
  assert.equal(track.attrs.class, 'match-track');
  const circumference = 2 * Math.PI * 7;
  assert.equal(fill.attrs['stroke-dasharray'], `${(circumference / 2).toFixed(2)} ${circumference.toFixed(2)}`);
  assert.equal(matchIcon(0, 'x').childNodes[0].childNodes.length, 1, 'a zero score draws only the track');
  assert.equal(matchIcon(null, 'x').attrs.class, 'match-icon match-none');
});

test('no resume: no match icons or detail rows', async () => {
  const { JobMatch } = load(404);
  assert.equal(await JobMatch.load(), false);
  const job = { match: { score: 90, matched: ['Go'], missing: [] } };
  assert.equal(JobMatch.matchOf(job), null);
  assert.deepEqual(plain(JobMatch.detailRows(job)), []);
});

test('with a resume: the tooltip shows the score and skills; unscored jobs get a gray icon', async () => {
  const { JobMatch } = load(200);
  assert.equal(await JobMatch.load(), true);
  const job = { match: { score: 72, matched: ['Go', 'Kubernetes', 'AWS', 'Docker', 'Linux'], missing: ['Terraform'] } };
  assert.deepEqual(plain(JobMatch.matchOf(job)), {
    score: 72, tip: 'Resume match 72/100 · you have Go, Kubernetes, AWS +2 more · missing Terraform',
  });
  assert.deepEqual(plain(JobMatch.detailRows(job)), [
    ['Resume match', '72/100'],
    ['Skills you have', 'Go, Kubernetes, AWS, Docker, Linux'],
    ['Skills to add', 'Terraform'],
  ]);
  const unscored = JobMatch.matchOf({ match: null });
  assert.equal(unscored.score, null);
  assert.match(unscored.tip, /not enough skills/);
});

test('required skills, substitutes, level and years show in the tooltip and the detail rows', async () => {
  const { JobMatch } = load(200);
  await JobMatch.load();
  const job = { match: {
    score: 64, matched: ['Go', 'AWS'], missing: ['Kafka', 'Rust', 'MySQL', 'Docker'],
    required: ['Go', 'Kafka', 'MySQL'], preferred: ['AWS', 'Rust'], level: 'above', yearsRequired: 5,
    related: [{ skill: 'MySQL', via: 'PostgreSQL' }],
  } };
  assert.equal(JobMatch.matchOf(job).tip,
    'Resume match 64/100 · you have Go, AWS · missing (required) Kafka · missing (nice to have) Rust · missing Docker · partly covered MySQL · level above yours · asks 5+ years');
  assert.deepEqual(plain(JobMatch.detailRows(job)), [
    ['Resume match', '64/100'],
    ['Skills you have (required)', 'Go'],
    ['Skills you have (nice to have)', 'AWS'],
    ['Skills to add (required)', 'Kafka'],
    ['Skills to add (nice to have)', 'Rust'],
    ['Skills to add', 'Docker'],
    ['Partly covered', 'MySQL (required): partly covered by your PostgreSQL'],
    ['Level', 'Above yours'],
    ['Experience', 'Asks 5+ years'],
  ]);
});

test('a matching or unknown level and no years add nothing; old matches lack the new fields', async () => {
  const { JobMatch } = load(200);
  await JobMatch.load();
  for (const extra of [{ level: 'match', yearsRequired: 0, related: [] }, { level: '' }, {}]) {
    const job = { match: { score: 50, matched: ['Go'], missing: ['Rust'], ...extra } };
    assert.equal(JobMatch.matchOf(job).tip, 'Resume match 50/100 · you have Go · missing Rust');
    const rows = plain(JobMatch.detailRows(job));
    assert.deepEqual(rows, [['Resume match', '50/100'], ['Skills you have', 'Go'], ['Skills to add', 'Rust']]);
  }
  assert.match(JobMatch.matchOf({ match: { score: 30, matched: [], missing: ['Go'], level: 'below' } }).tip, /level below yours$/);
});
