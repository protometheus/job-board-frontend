'use strict';

// Regression goldens: a change to any of these must be deliberate (UPDATE_GOLDEN=1 npm test).

const test = require('node:test');
const http = require('http');
const { createApp } = require('../src/app');
const { ROUTES } = require('../src/backendProxy');
const { assertGolden, fixture } = require('./helpers/golden');
const { loadPublic, node, outline } = require('./helpers/domSandbox');

test('golden: the proxy forwards exactly this method and path list', () => {
  assertGolden('proxy-routes.txt', ROUTES.map((r) => `${r.method} /api${r.path}`).join('\n'));
});

test('golden: security headers on a page, a 404 and an API error', async () => {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  server.on('request', createApp({ backendUrl: 'http://127.0.0.1:9', port }));
  try {
    const lines = [];
    for (const p of ['/', '/no-such-page', '/api/nope']) {
      const res = await fetch(`http://127.0.0.1:${port}${p}`);
      const names = ['content-security-policy', 'referrer-policy', 'strict-transport-security', 'x-content-type-options',
        'x-frame-options', 'cross-origin-opener-policy', 'cross-origin-resource-policy', 'x-dns-prefetch-control', 'x-powered-by'];
      lines.push(`# GET ${p} -> ${res.status}`, ...names.map((n) => `${n}: ${res.headers.get(n) ?? '(absent)'}`));
    }
    assertGolden('security-headers.txt', lines.join('\n'));
  } finally {
    server.close();
  }
});

/** The Job Boards cards as the page builds them, from recorded backend responses. */
async function renderJobs(jobs, resumeSaved) {
  const w = loadPublic(['match.js', 'highlight.js', 'detailSheet.js', 'resultsView.js', 'jobCards.js', 'jobTracking.js'], { resumeSaved });
  await w.JobMatch.load();
  const list = node('ul');
  const detail = node('section');
  const tracker = { stateOf: () => null, set() {}, isNew: () => false, isOpened: () => false, markOpened() {} };
  const tracking = w.JobTrackingUI.create(tracker);
  const view = w.JobCards.create({ list, detail, tracker, tracking, maxAgeLabel: () => 'Past month', hasResume: () => resumeSaved, onTracked() {}, onStatus() {} });
  view.render(jobs);
  const cards = outline(list);
  view.open(jobs[0]);
  return { cards, detail: outline(detail) };
}

test('golden: job cards and the detail panel render the search response', async () => {
  const { cards, detail } = await renderJobs(fixture('search.json').jobs, false);
  assertGolden('render-job-cards.txt', cards);
  assertGolden('render-job-detail.txt', detail);
});

test('golden: a resume-scored search shows match rings and the match rows', async () => {
  const { cards, detail } = await renderJobs(fixture('search-matched.json').jobs, true);
  assertGolden('render-job-cards-matched.txt', cards);
  assertGolden('render-job-detail-matched.txt', detail);
});

test('golden: the resume cards render the resume response', () => {
  const w = loadPublic(['atsReport.js', 'resumeNav.js', 'roleFit.js']);
  const r = fixture('resume.json');
  const parts = [];
  const nav = node('nav');
  w.JobResumeNav.render(nav, r);
  parts.push('# scoreboard', outline(nav));
  const report = node('div');
  w.JobATS.renderReport(report, r.ats);
  parts.push('# ATS report', outline(report));
  const view = node('div');
  w.JobATS.renderView(view, r.ats, r.parsedText);
  parts.push('# What an ATS sees', outline(view));
  const fit = node('div');
  w.JobRoleFit.render(fit, node('h2'), r.target);
  parts.push('# Fit', outline(fit));
  assertGolden('render-resume-cards.txt', parts.join('\n'));
});
