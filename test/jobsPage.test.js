'use strict';

// Pure helpers behind the Job Boards tab: filters, keyboard order, skill gaps, status line.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load(...files) {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, focus() { sandbox.document.activeElement = this; }, append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; }, addEventListener() {}, set textContent(v) { this.text = v; } });
  const classes = new Set();
  const body = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } };
  const sandbox = { document: { body, createElement: node, createElementNS: (_n, t) => node(t), createTextNode: (t) => ({ text: t }), addEventListener() {} }, URL, URLSearchParams };
  sandbox.mediaListeners = [];
  sandbox.matchMedia = () => ({ get matches() { return Boolean(sandbox.narrow); }, addEventListener: (_t, fn) => sandbox.mediaListeners.push(fn) });
  sandbox.resize = (narrow) => { sandbox.narrow = narrow; sandbox.mediaListeners.forEach((fn) => fn({ matches: narrow })); };
  sandbox.window = sandbox;
  for (const file of ['common.js', 'format.js', 'avatar.js', 'errorState.js', ...files]) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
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

test('a click outside closes every open dropdown except the one clicked in', () => {
  const { JobDropdowns } = load('dropdowns.js');
  const dropdown = (inside) => ({ open: true, contains: (t) => t === inside });
  const boards = dropdown('boards-checkbox');
  const filters = dropdown('salary-checkbox');
  const closed = { open: false, contains: () => false };
  JobDropdowns.closeOutside([boards, filters, closed], 'salary-checkbox');
  assert.equal(boards.open, false, 'the other dropdown closes');
  assert.equal(filters.open, true, 'a click inside keeps its own dropdown open');
  JobDropdowns.closeOutside([boards, filters, closed], 'page-body');
  assert.equal(filters.open, false, 'a click outside closes the filters dropdown');
  assert.equal(closed.open, false);
});

// A stand-in for the <p id="status"> line: its text is what replaceChildren last put in it.
function statusLine(count = 0) {
  const { JobStatusLine } = load('statusLine.js');
  const statusEl = {
    childNodes: [],
    replaceChildren(...c) { this.childNodes = c; },
    get textContent() { return this.childNodes.map((c) => (typeof c === 'string' ? c : c.text)).join(''); },
  };
  const line = JobStatusLine.create({ statusEl, maxAgeSelect: {}, filters: { count: () => count }, picker: {}, maxAgeLabel: () => '', rerun() {} });
  return { line, statusEl };
}

test('the status line says filters do not narrow tracked jobs', () => {
  const filtered = statusLine(1);
  filtered.line.tracked('saved', 2);
  assert.match(filtered.statusEl.textContent, /^2 saved jobs.*Filters apply to search results, not to saved jobs\.$/);
  const unfiltered = statusLine(0);
  unfiltered.line.tracked('saved', 2);
  assert.doesNotMatch(unfiltered.statusEl.textContent, /Filters/);
});

test('resume upload messages lead the one status line and outlast search updates', () => {
  const { line, statusEl } = statusLine();
  line.set('Searching…');
  assert.equal(statusEl.textContent, 'Searching…');
  line.notice('Resume uploaded: found 3 skills.', ' ', { text: 'See your skills' });
  assert.equal(statusEl.textContent, 'Resume uploaded: found 3 skills. See your skills · Searching…');
  line.results({ total: 80, page: 1, pageSize: 25, hasMore: true }, 0);
  assert.equal(statusEl.textContent, 'Resume uploaded: found 3 skills. See your skills · Showing 25 of 80+ jobs');
  line.notice('Upload failed: too big');
  assert.equal(statusEl.textContent, 'Upload failed: too big · Showing 25 of 80+ jobs', 'a new upload message replaces the old one');
});

test('skill gaps collapse to a one-line count that opens to the chips', () => {
  const { JobSkillGaps } = load('skillGaps.js');
  assert.equal(JobSkillGaps.summary(1), '1 skill these jobs want that you lack');
  assert.equal(JobSkillGaps.summary(6), '6 skills these jobs want that you lack');
  const panel = { replaceChildren(...c) { this.childNodes = c; } };
  const job = (missing) => ({ match: { missing } });
  JobSkillGaps.render(panel, [job(['Go', 'AWS']), job(['Go', 'AWS']), job(['Go'])]);
  assert.equal(panel.hidden, false);
  assert.equal(panel.childNodes[0].tag, 'summary', 'the count is the <details> summary');
  assert.equal(panel.childNodes[0].text, '2 skills these jobs want that you lack');
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /<details id="skill-gaps" class="skill-gaps" hidden><\/details>/, 'collapsed by default');
});

test('the Job Boards page has one status line and a "?" match legend next to Sort', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.equal((html.match(/role="status"/g) || []).length, 1);
  assert.doesNotMatch(html, /resume-upload-status|match-key/);
  assert.match(html, /<\/select>\s*<details class="dropdown match-help" id="match-help" hidden>[\s\S]*?id="match-legend"/);
  assert.match(fs.readFileSync(path.join(__dirname, '../public/js/boards.js'), 'utf8'), /matchHelp\.hidden = !has;/);
});

test('every dropdown on the Job Boards page is wired to close on an outside click', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.equal((html.match(/<details class="dropdown[ "]/g) || []).length, 4, 'job boards, More filters, the match legend and the shortcuts');
  assert.match(html, /<script src="\/js\/dropdowns\.js"><\/script>/);
  assert.match(fs.readFileSync(path.join(__dirname, '../public/js/boards.js'), 'utf8'), /JobDropdowns\.attach\(\)/);
});

test('a job card shows salary as a chip, the source last and quietest, and reposts as ↻', () => {
  const w = load('match.js', 'detailSheet.js', 'resultsView.js', 'jobCards.js');
  const list = { childNodes: [], append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; } };
  const tracking = { toggleGroup: () => null, badgesOf: () => [], cardClassOf: () => [] };
  w.JobCards.create({ list, detail: {}, tracker: {}, tracking, maxAgeLabel: () => 'Past month', hasResume: () => false, onTracked() {}, onStatus() {} })
    .render([
      { source: 'r', id: '1', title: 'Dev', workplaceType: 'Hybrid', salary: '$100k', ageDays: 2, sourceName: 'Remotive', repostCount: 2, lastRepostedAt: '2026-11-30T00:00:00Z' },
      { source: 'r', id: '2', title: 'Ops', ageDays: null, sourceName: 'Jobicy' },
    ]);
  const [first, second] = list.childNodes.map((li) => li.childNodes[0]);
  const sub = (card) => card.childNodes.find((c) => c.attrs && c.attrs.class === 'job-submeta');
  assert.deepEqual(
    sub(first).childNodes.map((c) => (c.tag ? [c.attrs.class || '', c.text] : c.text)),
    [['', 'Hybrid'], ' · ', ['submeta-salary', '$100k'], ' · ', ['', '2 days ago'], ' · ', ['submeta-source', 'Remotive']]
  );
  assert.deepEqual(sub(second).childNodes.map((c) => c.text), ['Jobicy'], 'empty parts are skipped');
  const repost = first.childNodes[0].childNodes.find((c) => c.attrs && c.attrs.class === 'warn-icon info');
  assert.equal(repost.text, '↻');
  assert.match(repost.attrs['aria-label'], /^Reposted 2 times/);
  assert.equal(repost.attrs['data-tip'], repost.attrs['aria-label']);
  assert.equal(w.JobUI.warningIcon('Old').text, '!', 'the age warning keeps its "!"');
});

test('the job detail pins title and actions, shows one facts line, and keeps the match rows', () => {
  const w = load('match.js', 'highlight.js', 'detailSheet.js', 'resultsView.js', 'jobCards.js', 'jobTracking.js');
  const store = {};
  const tracker = { stateOf: (j) => store[j.id] || null, set: (j, s) => { store[j.id] = s; }, isNew: () => false, isOpened: () => false, markOpened() {} };
  const tracking = w.JobTrackingUI.create(tracker);
  const list = { childNodes: [], append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; }, querySelectorAll: () => [] };
  const detail = { childNodes: [], append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; } };
  const job = {
    source: 'r', id: '1', title: 'Dev', company: 'Acme', location: 'USA', workplaceType: 'Remote', salary: '$100k',
    postedAt: 'not a date', sourceName: 'Remotive', url: 'https://example.com/j', description: 'Build things.',
  };
  const view = w.JobCards.create({ list, detail, tracker, tracking, maxAgeLabel: () => '', hasResume: () => true, onTracked: (j) => view.refresh(j, { detail: true }), onStatus() {} });
  view.render([job]);
  view.open(job);
  const [head, facts] = detail.childNodes;
  assert.equal(head.attrs.class, 'detail-head');
  assert.deepEqual([head.childNodes[0].attrs.class, head.childNodes[0].text], ['secondary detail-close', '← Back to jobs']);
  assert.equal(head.childNodes[1].text, 'Dev');
  const actions = head.childNodes[2].childNodes;
  assert.deepEqual(actions.map((a) => a.attrs.class), ['button-link', 'secondary', 'track-group'], 'View is primary without Apply; Tailor is secondary');
  assert.equal(facts.attrs.class, 'detail-facts');
  assert.equal(facts.text, 'Acme · USA · Remote · $100k · via Remotive', 'one line, empty parts skipped');
  assert.ok(!detail.childNodes.some((c) => c.tag === 'dl'), 'no repeated company/location rows');

  const group = actions[2];
  assert.equal(group.attrs.role, 'group');
  assert.deepEqual(group.childNodes.map((b) => [b.text, b.attrs['aria-pressed'], b.attrs['aria-keyshortcuts']]),
    [['☆ Save', 'false', 's'], ['Applied', 'false', 'a'], ['Hide', 'false', 'h']]);
  tracking.toggle(job, 'saved', (j) => view.refresh(j, { detail: true }));
  const saved = detail.childNodes[0].childNodes[2].childNodes[2].childNodes[0];
  assert.deepEqual([saved.text, saved.attrs['aria-pressed']], ['★ Saved', 'true'], 'the s shortcut redraws the pressed toggle');
});

test('the Job Boards page alone is wider, the detail panel gets 3/5, and its pinned header is opaque', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  assert.match(fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8'), /<body class="jobs-page">/);
  for (const page of ['resume.html', 'about.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../public', page), 'utf8'), /jobs-page/);
  }
  assert.match(css, /\.jobs-page \.container \{ max-width: 1280px; \}/);
  assert.match(css, /grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\)/);
  assert.match(css, /\.detail-head \{[^}]*position: sticky;[^}]*background: var\(--surface\);/);
});

test('page actions sit outside the filter row: Upload resume in the header, ↻ by the status line', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const filterRow = html.match(/<div class="filter-row">[\s\S]*?<\/form>/)[0];
  assert.doesNotMatch(filterRow, /id="refresh"|id="resume-upload"|name="view"/, 'only filters in the filter row');
  assert.match(html, /<header[\s\S]*<\/nav>\s*<button type="button" id="resume-upload"[\s\S]*<\/header>/, 'upload right of the tabs');
  assert.match(html, /<div class="status-row">\s*<button type="button" id="refresh" class="icon-button" aria-label="Refresh results" title="[^"]+">↻<\/button>\s*<p id="status"/);
  assert.doesNotMatch(html, /class="shortcuts muted"/, 'no always-on shortcuts line');
  assert.match(html, /<details class="dropdown shortcuts-help" id="shortcuts-help">[\s\S]*?<kbd>\?<\/kbd>/);
});

test('the view tabs sit above the job list with tracker counts and one pressed tab', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /id="view-tabs" class="view-tabs" role="group"[\s\S]*?<\/div>[\s\S]*?<div class="layout">/);
  assert.deepEqual([...html.matchAll(/data-view="(\w+)"/g)].map((m) => m[1]), ['all', 'saved', 'applied', 'hidden']);

  const w = load('jobTracking.js');
  const counts = { saved: 3, applied: 1, hidden: 0 };
  const tracking = w.JobTrackingUI.create({ counts: () => counts });
  const tab = (view) => ({
    dataset: { view }, attrs: {}, childNodes: [], listeners: [],
    setAttribute(k, v) { this.attrs[k] = v; }, replaceChildren(...c) { this.childNodes = c; },
    addEventListener(_t, fn) { this.listeners.push(fn); },
    get label() { return this.childNodes.map((c) => (typeof c === 'string' ? c : c.text)).join(''); },
  });
  const tabs = ['all', 'saved', 'applied', 'hidden'].map(tab);
  const picked = [];
  const ctl = tracking.viewTabs(tabs, (v) => picked.push(v));
  ctl.set('applied');
  assert.deepEqual(tabs.map((t) => [t.label, t.attrs['aria-pressed']]),
    [['All', 'false'], ['Saved 3', 'false'], ['Applied 1', 'true'], ['Hidden 0', 'false']]);
  ctl.set('bogus');
  assert.equal(ctl.current(), 'all', 'an unknown view from the URL falls back to All');
  counts.saved = 4;
  tabs[1].listeners[0]();
  assert.deepEqual(picked, ['saved']);
  assert.deepEqual([tabs[1].label, tabs[1].attrs['aria-pressed'], tabs[0].attrs['aria-pressed']], ['Saved 4', 'true', 'false']);
});

test('the ? key opens the keyboard shortcuts popover', () => {
  const w = load('keyboard.js');
  let onKey;
  w.document.addEventListener = (_t, fn) => { onKey = fn; };
  w.document.querySelector = () => null;
  let focused = false;
  const shortcuts = { open: false, querySelector: () => ({ focus() { focused = true; } }) };
  w.JobKeyboard.attach({ view: {}, search: {}, shortcuts, onTrack() {} });
  let prevented = false;
  onKey({ key: '?', target: { tagName: 'BODY', classList: { contains: () => false } }, preventDefault() { prevented = true; } });
  assert.deepEqual([shortcuts.open, focused, prevented], [true, true, true]);
  shortcuts.open = false;
  onKey({ key: '?', target: { tagName: 'INPUT' }, preventDefault() {} });
  assert.equal(shortcuts.open, false, 'typing ? into a field is left alone');
});

test('on narrow screens the job detail is a sheet: Back or Escape closes it and refocuses the card', () => {
  const w = load('detailSheet.js', 'keyboard.js');
  const log = [];
  const back = { focus: () => log.push('back') };
  const card = { focus: () => log.push('card'), scrollIntoView: () => log.push('scroll') };
  const detail = { hidden: false, querySelector: (sel) => (sel === '.detail-close' ? back : null) };
  const sheet = w.JobDetailSheet.create(detail);
  const body = w.document.body.classList;

  sheet.show(card);
  assert.ok(!body.contains('sheet-open'), 'wide screens: the side panel, not a sheet');
  assert.equal(sheet.isOpen(), false);
  assert.deepEqual(log, [], 'wide screens: focus stays put');
  sheet.close();
  assert.deepEqual(log, [], 'wide screens: nothing to close');

  w.narrow = true;
  sheet.show(card);
  assert.equal(sheet.isOpen(), true);
  assert.deepEqual(log, ['back'], 'focus moves to Back to jobs');

  let onKey;
  w.document.addEventListener = (_t, fn) => { onKey = fn; };
  w.document.querySelector = () => null;
  const view = { sheet, jobs: () => ['a', 'b'], openJob: () => 'a', open() {}, cardOf: () => card };
  w.JobKeyboard.attach({ view, search: {}, shortcuts: {}, onTrack() {} });
  const press = (key) => {
    let prevented = false;
    onKey({ key, target: { tagName: 'BUTTON', classList: { contains: () => false } }, preventDefault() { prevented = true; } });
    return prevented;
  };
  log.length = 0;
  assert.equal(press('j'), true);
  assert.deepEqual(log, [], 'j/k in the sheet leave focus in it');
  assert.equal(press('Escape'), true);
  assert.ok(!body.contains('sheet-open'));
  assert.deepEqual(log, ['card', 'scroll'], 'Escape returns focus to the card that opened it');
  assert.equal(press('Escape'), false, 'Escape with no sheet open is left alone');

  w.narrow = false;
  assert.equal(press('j'), true);
  assert.deepEqual(log, ['card', 'scroll', 'card', 'scroll'], 'wide screens: j focuses the card as before');
});

test('the narrow-screen sheet makes the page behind it inert, and opens only when a job is opened while narrow', () => {
  const w = load('detailSheet.js');
  const log = [];
  const tree = (name, children = []) => {
    const n = { name, inert: false, children, parentElement: null, focus: () => log.push(name), scrollIntoView() {} };
    children.forEach((c) => { c.parentElement = n; });
    return n;
  };
  const back = tree('back');
  const card = tree('card');
  const detail = tree('detail', [back]);
  detail.hidden = false;
  detail.querySelector = () => back;
  detail.contains = (n) => n === back;
  const list = tree('list', [card]);
  const header = tree('header');
  const html = tree('body', [header, tree('main', [tree('layout', [list, detail])])]);
  const sheet = w.JobDetailSheet.create(detail);
  const body = w.document.body.classList;
  const inert = () => [header, list, detail, html.children[1]].map((n) => n.inert);

  sheet.show(card);
  w.resize(true);
  assert.ok(!body.contains('sheet-open'), 'narrowing keeps the job selected but does not pop the sheet');
  assert.deepEqual(inert(), [false, false, false, false]);

  sheet.show(card);
  assert.ok(sheet.isOpen());
  assert.deepEqual(inert(), [true, true, false, false], 'everything but the sheet and its ancestors is inert');
  sheet.close();
  assert.deepEqual(inert(), [false, false, false, false], 'closing releases the page');
  assert.deepEqual(log, ['back', 'card']);

  sheet.show(card);
  w.resize(false);
  assert.ok(!body.contains('sheet-open'), 'widening ends sheet mode: no scroll lock');
  assert.deepEqual(inert(), [false, false, false, false], 'and no inert page');

  log.length = 0;
  w.document.activeElement = back;
  w.resize(true);
  assert.ok(!body.contains('sheet-open'));
  assert.deepEqual(log, ['card'], 'focus in the hidden side panel moves to its card');
});

test('Save / Applied / Hide and Back keep focus after the detail redraws', () => {
  const w = load('match.js', 'highlight.js', 'detailSheet.js', 'resultsView.js', 'jobCards.js', 'jobTracking.js');
  const store = {};
  const tracker = { stateOf: (j) => store[j.id] || null, set: (j, s) => { store[j.id] = s; }, isNew: () => false, isOpened: () => false, markOpened() {} };
  const tracking = w.JobTrackingUI.create(tracker);
  const nodes = (root) => [root, ...(root.childNodes || []).flatMap(nodes)];
  const list = { childNodes: [], append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; }, querySelectorAll: () => [] };
  const detail = {
    childNodes: [], append(...c) { this.childNodes.push(...c); }, replaceChildren(...c) { this.childNodes = c; },
    contains(n) { return nodes(this).includes(n); },
    querySelector(sel) { const a = /data-action="(\w+)"/.exec(sel)[1]; return nodes(this).find((n) => n.attrs && n.attrs['data-action'] === a) || null; },
  };
  const job = { source: 'r', id: '1', title: 'Dev', company: 'Acme', url: 'https://example.com/j', description: 'Build things.' };
  const view = w.JobCards.create({ list, detail, tracker, tracking, maxAgeLabel: () => '', hasResume: () => false, onTracked: (j) => view.refresh(j, { detail: true }), onStatus() {} });
  view.render([job]);
  view.open(job);
  const byAction = (a) => detail.querySelector(`[data-action="${a}"]`);
  for (const action of ['saved', 'applied', 'hidden', 'close']) {
    const before = byAction(action);
    before.focus();
    if (action === 'close') tracking.toggle(job, 'saved', (j) => view.refresh(j, { detail: true }));
    else tracking.toggle(job, action, (j) => view.refresh(j, { detail: true }));
    const after = byAction(action);
    assert.notEqual(after, before, 'the panel was redrawn');
    assert.equal(w.document.activeElement, after, `focus returns to ${action}`);
  }
  w.document.activeElement = null;
  tracking.toggle(job, 'saved', (j) => view.refresh(j, { detail: true }));
  assert.equal(w.document.activeElement, null, 'focus outside the panel is left alone');
});

test('the narrow-screen sheet is CSS-only below the 860px breakpoint, with reduced motion respected', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/styles.css'), 'utf8');
  assert.match(css, /\.detail-close \{ display: none; \}/);
  const narrow = css.slice(css.indexOf('@media (max-width: 859.98px)'));
  assert.match(narrow, /body:not\(\.sheet-open\) \.job-detail \{ display: none; \}/);
  assert.match(narrow, /\.job-detail \{[^}]*position: fixed;[^}]*inset: 0;/);
  assert.match(narrow, /body\.sheet-open \{ overflow: hidden; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.job-detail \{ animation: none; \} \}/);
  assert.equal(load('detailSheet.js').JobDetailSheet.NARROW, '(max-width: 859.98px)', 'JS and CSS share the breakpoint');
});
