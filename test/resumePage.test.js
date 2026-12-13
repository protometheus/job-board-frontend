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

test('the scoreboard nav shows each card with its result: skills, fit, ATS', () => {
  const { JobResumeNav } = load('resumeNav.js');
  assert.deepEqual(plain(JobResumeNav.links(null)), []);
  const r = { skills: [{}, {}], target: { recognized: true, score: 64 }, ats: { score: 72, checks: [{}] } };
  assert.deepEqual(plain(JobResumeNav.links(r)).map((l) => [l.href, l.label, l.value, l.score]), [
    ['#resume-profile', 'Skills', '2', null], ['#target-card', 'Fit', '64/100', 64],
    ['#ats-report-card', 'ATS', '72/100', 72], ['#ats-view-card', 'ATS view', '', null],
  ]);
  const noTarget = plain(JobResumeNav.links({ skills: [], ats: { checks: [] } }));
  assert.deepEqual(noTarget.map((l) => l.value), ['0', 'Add target'], 'no target: the fit link invites adding one; no ATS links');
  assert.equal(plain(JobResumeNav.links({ skills: [], target: { recognized: false, score: 0 }, ats: { checks: [] } }))[1].value, 'Not scored');
});

test('the scoreboard draws a dot and value per score, and Print as a quiet link button', () => {
  const { JobResumeNav } = load('resumeNav.js');
  const nav = { replaceChildren(...c) { this.kids = c; } };
  JobResumeNav.render(nav, { skills: [{}], target: { recognized: true, score: 85 }, ats: { score: 45, checks: [{}] } });
  assert.equal(nav.hidden, false);
  const [list, print] = nav.kids;
  const fit = list.childNodes[1].childNodes[0];
  assert.deepEqual(fit.childNodes.map((n) => n.attrs.class), ['nav-label', 'status-dot match-strong', 'nav-value']);
  assert.equal(fit.childNodes[1].attrs['aria-hidden'], 'true', 'the dot is decoration; the value is text');
  assert.deepEqual([print.attrs.class, print.text], ['link-button print-button', 'Print']);
  JobResumeNav.render(nav, null);
  assert.equal(nav.hidden, true);
});

test('printing opens collapsed report parts and closes them again afterwards', () => {
  const { JobResumeNav } = load('resumeNav.js');
  const passed = { open: false };
  const text = { open: false };
  const root = { querySelectorAll: (sel) => (sel === 'details.print-open:not([open])' ? [passed, text] : []) };
  const handlers = {};
  JobResumeNav.attachPrint(root, { addEventListener: (e, f) => { handlers[e] = f; } });
  handlers.beforeprint();
  assert.deepEqual([passed.open, text.open], [true, true]);
  handlers.afterprint();
  assert.deepEqual([passed.open, text.open], [false, false]);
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

const html = () => fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
const section = (page, id) => page.slice(page.indexOf(`id="${id}"`), page.indexOf('</section>', page.indexOf(`id="${id}"`)));

test('before an upload the drop zone leads; after it, a compact bar with Replace and Delete', () => {
  const page = html();
  const at = (s) => page.indexOf(s);
  assert.ok(at('<h1>Resume</h1>') < at('id="drop-zone"'));
  assert.ok(at('id="drop-zone"') < at('id="resume-bar"'));
  assert.match(page, /id="drop-zone">\s*<p class="drop-lead">Upload your resume[^<]*<\/p>\s*<button type="button" id="resume-upload">Upload resume<\/button>/);
  assert.doesNotMatch(page.slice(at('id="drop-zone"'), at('id="resume-bar"')), /drop-note/, 'the drop zone has no privacy note');
  assert.match(page, /<div class="resume-bar" id="resume-bar" hidden>[\s\S]*?Resume analyzed[\s\S]*?id="resume-replace"[^>]*>Replace<[\s\S]*?id="resume-delete"[^>]*>Delete<[\s\S]*?class="drop-note muted">Read on this machine/);
  assert.doesNotMatch(section(page, 'resume-profile'), /resume-delete|resume-stale/, 'Delete and the stale note moved out of the Keywords card');
  assert.ok(at('id="resume-stale"') < at('id="report-nav"'), 'the stale warning sits near the top');
  assert.match(page, /<main class="container resume-page" id="resume-page">/, 'the page itself takes drops');
});

test('the target job lives in the fit card, which shows before an upload too', () => {
  const page = html();
  assert.match(page, /<section id="target-card" class="resume-profile target-card is-empty" aria-labelledby="target-heading">/);
  const card = section(page, 'target-card');
  for (const id of ['target-role', 'target-update', 'target-change', 'target-fit']) assert.match(card, new RegExp(`id="${id}"`), id);
  assert.ok(page.indexOf('/js/resumeTarget.js') < page.indexOf('/js/resume.js'));
  assert.ok(page.indexOf('/js/roleFit.js') < page.indexOf('/js/resumeTarget.js'));
});

test('the target card: a form until a target is set, then the fit with Change', () => {
  const { JobResumeTarget } = load('titleAutocomplete.js', 'resumeTarget.js');
  const v = (r, editing = false) => plain(JobResumeTarget.view(r, editing));
  assert.deepEqual(v(null), { set: false, formOpen: true, button: null, label: 'Add a target job' }, 'before upload: the upload carries it');
  assert.deepEqual(v({ target: null }), { set: false, formOpen: true, button: 'Get fit', label: 'Add a target job' });
  assert.deepEqual(v({ target: { title: 'SRE' } }), { set: true, formOpen: false, button: 'Update fit', label: 'New target job' });
  assert.equal(v({ target: { title: 'SRE' } }, true).formOpen, true, 'Change opens the form');
});

test('the Keywords card shows one facts line and a short add-skill hint with a "?" popover', () => {
  const card = section(html(), 'resume-profile');
  assert.doesNotMatch(card, /<dl/);
  assert.match(card, /<p id="resume-facts" class="resume-facts"><\/p>/);
  assert.match(card, /<span class="muted">× removes one\.<\/span>/);
  assert.match(card, /<details class="dropdown match-help skill-help" id="skill-help">[\s\S]*?corrected list[\s\S]*?familiar with[\s\S]*?<\/details>/);
});

test('the match colors show as a "?" popover, not a section at the bottom', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  assert.doesNotMatch(html, /Match colors|class="legend"/);
  assert.match(html, /<details class="dropdown match-help" id="match-help">[\s\S]*?id="match-legend" class="legend-list"/);
  assert.ok(html.indexOf('/js/dropdowns.js') < html.indexOf('/js/resume.js'));
  assert.equal((html.match(/id="match-legend"/g) || []).length, 1);
});

test('print hides the page controls and expands collapsed parts; narrow screens stack', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  const print = css.slice(css.indexOf('@media print'));
  for (const sel of ['#target-form', '.drop-zone', '.resume-bar-actions', '.report-nav', '.match-help', '.copy-button', '.skill-add']) {
    assert.ok(print.includes(sel), `${sel} is hidden in print`);
  }
  assert.match(print, /details\.print-open::details-content/);
  assert.match(css, /\.resume-page \{ max-width: 960px;/);
  assert.match(css, /\.report-nav ul \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/, 'the nav scrolls instead of wrapping');
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.resume-profile/);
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

test('the session target job follows the accepted target and is cleared on delete', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/js/resume.js'), 'utf8');
  const render = src.slice(src.indexOf('function render(r)'), src.indexOf('renderHeader(r);', src.indexOf('function render(r)')));
  assert.match(render, /targetJob\.set\(r\.target \? r\.target\.title : ''\)/, 'render syncs what the backend accepted');
  assert.match(src, /if \(!loaded\) window\.JobUI\.targetJob\.set\(e\.target\.value\)/, 'typed titles count only before an upload');
  const del = src.slice(src.indexOf("method: 'DELETE'"), src.indexOf("say('Resume data deleted.')"));
  assert.match(del, /targetJob\.set\(''\)/, 'deleting the resume clears the default');
});
