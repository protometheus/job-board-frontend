'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/** A tiny DOM: enough for el() and replaceChildren, with textContent for checks. */
function fakeDocument() {
  const node = (tag) => ({
    tag, attrs: {}, children: [], textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener() {},
    append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.children = c; },
  });
  return { createElement: node, createElementNS: (_, tag) => node(tag), createTextNode: (t) => ({ textContent: t, children: [] }) };
}

function load() {
  const sandbox = { document: fakeDocument() };
  sandbox.window = sandbox;
  for (const f of ['common.js', 'atsReport.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', f), 'utf8'), sandbox);
  }
  return { ats: sandbox.window.JobATS, document: sandbox.document };
}

/** All text in a fake node tree, in order. */
const text = (n) => [n.textContent, ...(n.children || []).map(text)].filter(Boolean).join('|');
const plain = (v) => JSON.parse(JSON.stringify(v));

const report = {
  score: 64, format: 'pdf',
  checks: [
    { id: 'email', title: 'Email address', status: 'pass', detail: 'Found.' },
    { id: 'dates', title: 'Employment dates', status: 'warn', detail: 'Mixed formats.' },
    { id: 'sections', title: 'Standard section headings', status: 'fail', detail: 'Missing headings.' },
    { id: 'links', title: 'Profile links', status: 'warn', detail: 'None.' },
  ],
  sections: [{ name: 'Experience', found: true }, { name: 'Skills', found: false }],
  contact: [{ label: 'Email', found: true, value: 'sam@example.com' }, { label: 'Phone', found: false, value: '' }],
  stats: { words: 420, lines: 40, bullets: 12, dateRanges: 3, quantified: 5, pages: 1 },
};

test('checks are ordered fail, warn, pass and counted', () => {
  const { ats } = load();
  assert.deepEqual(plain(ats.sortChecks(report.checks).map((c) => c.id)), ['sections', 'dates', 'links', 'email']);
  assert.deepEqual(plain(ats.counts(report.checks)), { pass: 1, warn: 2, fail: 1 });
  assert.equal(ats.countsText({ pass: 1, warn: 2, fail: 1 }), '1 passed · 2 warnings · 1 failed');
});

test('contact rows show the one-time value, else found / not found', () => {
  const { ats } = load();
  assert.equal(ats.contactText({ found: true, value: 'sam@example.com' }), 'sam@example.com');
  assert.equal(ats.contactText({ found: true, value: '' }), 'Found');
  assert.equal(ats.contactText({ found: false, value: '' }), 'Not found');
});

test('the report renders the score, checks, headings and counts', () => {
  const { ats, document } = load();
  const box = document.createElement('div');
  ats.renderReport(box, report);
  const t = text(box);
  assert.match(t, /64\/100/);
  assert.match(t, /1 passed · 2 warnings · 1 failed/);
  assert.ok(t.indexOf('Standard section headings') < t.indexOf('Email address'), 'failures come first');
  assert.match(t, /✓ Experience\|.*✗ Skills/);
  assert.match(t, /Pages\|1/);
});

test('the ATS view shows parsed text only when the upload sent it', () => {
  const { ats, document } = load();
  const box = document.createElement('div');
  ats.renderView(box, report, 'Sam Example\nsam@example.com');
  assert.match(text(box), /sam@example\.com\|Phone\|Not found/);
  const pre = box.children.find((c) => c.tag === 'pre');
  assert.equal(pre.textContent, 'Sam Example\nsam@example.com');

  ats.renderView(box, { ...report, contact: [{ label: 'Email', found: true, value: '' }] }, null);
  assert.equal(box.children.find((c) => c.tag === 'pre'), undefined);
  assert.match(text(box), /Email\|Found/);
  assert.match(text(box), /never saved/);
});

test('the Resume page has the ATS cards and loads the module before resume.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  for (const id of ['ats-report-card', 'ats-report', 'ats-view-card', 'ats-view']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /Keywords identified/);
  assert.ok(html.indexOf('/js/atsReport.js') < html.indexOf('/js/resume.js'));
});

test('the hidden attribute wins over display rules, so the stale note can be hidden', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  assert.match(html, /id="resume-stale" class="warn-note" hidden/);
});
