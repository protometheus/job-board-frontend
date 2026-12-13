'use strict';

// Relative dates, salary text, the company avatar, the copy-link button and the retry state.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(...files) {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], listeners: {}, setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; }, addEventListener(t, fn) { this.listeners[t] = fn; }, set textContent(v) { this.text = v; }, get textContent() { return this.text; } });
  const sandbox = { document: { createElement: node, createTextNode: (t) => ({ text: t }) }, navigator: {}, setTimeout, clearTimeout };
  sandbox.window = sandbox;
  for (const file of ['common.js', ...files]) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  return sandbox;
}

test('relative dates read naturally', () => {
  const { JobFormat: f } = load('format.js');
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(f.relativeDate('2026-12-13T08:00:00Z', now), 'today');
  assert.equal(f.relativeDate('2026-12-12T12:00:00Z', now), 'yesterday');
  assert.equal(f.relativeDate('2026-12-11T12:00:00Z', now), '2 days ago');
  assert.equal(f.relativeDate('2026-11-29T12:00:00Z', now), '2 weeks ago');
  assert.equal(f.relativeDate('2026-08-13T12:00:00Z', now), '4 months ago');
  assert.equal(f.relativeDate('nonsense', now), '');
  assert.equal(f.relativeDays(null), '');
  assert.equal(f.relativeDays(4.7), '5 days ago');
});

test('salary text is one style: en dash, lowercase k', () => {
  const { JobFormat: f } = load('format.js');
  assert.equal(f.salary('$120K-$150K'), '$120k – $150k');
  assert.equal(f.salary('$90,000  to  $110,000'), '$90,000 – $110,000');
  assert.equal(f.salary('£50k — £60k'), '£50k – £60k');
  assert.equal(f.salary(''), '');
  assert.equal(f.salary(undefined), '');
});

test('the avatar shows the company initial, stable color, hidden from screen readers', () => {
  const { JobAvatar } = load('avatar.js');
  const a = JobAvatar.create('  acme corp');
  assert.equal(a.text, 'A');
  assert.equal(a.attrs['aria-hidden'], 'true');
  assert.match(a.attrs.class, /^avatar avatar-[0-7]$/);
  assert.equal(JobAvatar.hueOf('Acme'), JobAvatar.hueOf('Acme'));
  assert.equal(JobAvatar.create(''), null);
  assert.equal(JobAvatar.create('!!!'), null);
});

test('copy link confirms with text, then restores the label', async () => {
  const { JobCopyLink } = load('copyLink.js');
  const button = { text: 'Copy link', get textContent() { return this.text; }, set textContent(v) { this.text = v; }, addEventListener(_t, fn) { this.click = fn; } };
  let copied = null;
  const timers = [];
  JobCopyLink.attach(button, { url: () => 'http://x/?q=go', clipboard: { writeText: async (s) => { copied = s; } }, setTimer: (fn) => { timers.push(fn); return 1; } });
  await button.click();
  assert.equal(copied, 'http://x/?q=go');
  assert.equal(button.textContent, 'Link copied');
  timers[0]();
  assert.equal(button.textContent, 'Copy link');
  JobCopyLink.attach(button, { clipboard: { writeText: async () => { throw new Error('denied'); } }, setTimer: () => 1 });
  await button.click();
  assert.equal(button.textContent, 'Could not copy');
});

test('an error state is the message plus a Retry button that retries', () => {
  const { JobErrorState } = load('errorState.js');
  const container = { replaceChildren(...c) { this.childNodes = c; } };
  let retried = 0;
  JobErrorState.show(container, 'Search failed.', () => { retried++; });
  const button = container.childNodes[2];
  assert.equal(button.text, 'Retry');
  button.listeners.click();
  assert.equal(retried, 1);
});
