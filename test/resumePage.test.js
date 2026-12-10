'use strict';

// Pure helpers behind the Resume tab: the section nav, skill suggestions, accepted drops.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.childNodes.push(...c); }, addEventListener() {}, set textContent(v) { this.text = v; } });
  const sandbox = { document: { createElement: node, createElementNS: (_n, t) => node(t), createTextNode: (t) => ({ text: t }) }, URL, fetch: async () => ({ ok: false }) };
  sandbox.window = sandbox;
  for (const file of ['common.js', ...files]) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  return sandbox.window;
}

test('the report nav links each card that shows, with its score', () => {
  const { JobResumeNav } = load('resumeNav.js');
  assert.deepEqual(plain(JobResumeNav.links(null)), []);
  const r = { skills: [{}, {}], target: { recognized: true, score: 64 }, ats: { score: 72, checks: [{}] } };
  assert.deepEqual(plain(JobResumeNav.links(r)), [
    ['#resume-profile', 'Keywords (2)', null], ['#target-card', 'Fit', 64], ['#ats-report-card', 'ATS report', 72], ['#ats-view-card', 'What an ATS sees', null],
  ]);
  assert.equal(plain(JobResumeNav.links({ skills: [], target: { recognized: false, score: 0 }, ats: { checks: [] } })).length, 2);
});

test('add-skill suggestions leave out skills already listed', () => {
  const { JobSkillEditor } = load('skillEditor.js');
  const catalog = [{ name: 'Go' }, { name: 'Kubernetes' }, { name: 'AWS' }];
  assert.deepEqual(plain(JobSkillEditor.suggestions(catalog, [{ name: 'go' }])), ['Kubernetes', 'AWS']);
});

test('only resume file types can be dropped', () => {
  const { JobResumeUpload } = load('resumeUpload.js');
  for (const ok of ['cv.pdf', 'CV.DOCX', 'notes.md', 'a.txt']) assert.ok(JobResumeUpload.accepted(ok), ok);
  for (const bad of ['cv.doc', 'photo.png', 'pdf']) assert.ok(!JobResumeUpload.accepted(bad), bad);
});

test('a skill edit reports the re-checked ATS score next to the form', () => {
  const { JobSkillEditor } = load('skillEditor.js');
  const r = (score) => ({ ats: { score, checks: [{}] } });
  assert.equal(JobSkillEditor.doneText('Added Go', 68, r(72)), 'Added Go. ATS report re-checked: 68 → 72/100. Job matches use the updated skills.');
  assert.equal(JobSkillEditor.doneText('Removed Java', 72, r(72)), 'Removed Java. ATS report re-checked: still 72/100. Job matches use the updated skills.');
  assert.equal(JobSkillEditor.doneText('Added Go', null, { ats: { score: 0, checks: [] } }), 'Added Go. Job matches use the updated skills.', 'no report (older rules): no score');
});

test('the add-skill form has its own status line, so results show where the user clicked', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  assert.match(html, /<form id="skill-add"[\s\S]*class="skill-status status" role="status"[\s\S]*<\/form>/);
});

test('the drop zone leads the page, with the privacy note inside it, then the target job', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  const at = (s) => html.indexOf(s);
  assert.ok(at('<h1>Resume</h1>') < at('id="drop-zone"'));
  assert.ok(at('id="drop-zone"') < at('class="target-role"'), 'the target job comes after the drop zone');
  assert.match(html, /id="drop-zone">[\s\S]*?class="drop-note muted">Read on this machine[\s\S]*?<\/div>\s*<div class="target-role">/);
  assert.ok(at('id="target-update"') > -1, 'Update fit stays');
});

test('the match colors show as a "?" popover, not a section at the bottom', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  assert.doesNotMatch(html, /Match colors|class="legend"/);
  assert.match(html, /<details class="dropdown match-help" id="match-help">[\s\S]*?id="match-legend" class="legend-list"/);
  assert.ok(html.indexOf('/js/dropdowns.js') < html.indexOf('/js/resume.js'));
  assert.equal((html.match(/id="match-legend"/g) || []).length, 1);
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  for (const sel of ['.target-role', '.drop-zone', '.resume-intro']) assert.ok(print.includes(sel), `${sel} is hidden in print`);
});

test('a skill only mentioned as "familiar with" gets a subtle marker and says it counts less', () => {
  const { JobSkillEditor } = load('skillEditor.js');
  const form = { querySelector: () => ({}), addEventListener() {} };
  const editor = JobSkillEditor.create({ form, datalist: { replaceChildren() {} }, onSaved() {} });
  const weak = editor.chip({ name: 'Rust', mentions: 1, strength: 'weak' });
  assert.equal(weak.attrs.class, 'chip chip-weak');
  assert.equal(weak.attrs.title, 'Mentioned 1 time. Only mentioned as familiar with: counts less in matches');
  for (const strength of ['strong', 'normal', undefined]) {
    const chip = editor.chip({ name: 'Go', mentions: 3, strength });
    assert.deepEqual([chip.attrs.class, chip.attrs.title], ['chip', 'Mentioned 3 times'], String(strength));
  }
});
