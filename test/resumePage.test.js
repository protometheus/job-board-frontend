'use strict';

// Pure helpers behind the Resume tab: the section nav, skill suggestions, accepted drops.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.childNodes.push(...c); }, set textContent(v) { this.text = v; } });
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
