'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function fakeDocument() {
  const node = (tag) => ({
    tag, attrs: {}, children: [], textContent: '',
    setAttribute(k, v) { this.attrs[k] = v; },
    append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.children = c; },
  });
  return { createElement: node, createElementNS: (_, tag) => node(tag), createTextNode: (t) => ({ textContent: t, children: [] }) };
}

function load() {
  const sandbox = { document: fakeDocument() };
  sandbox.window = sandbox;
  for (const f of ['common.js', 'roleFit.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', f), 'utf8'), sandbox);
  }
  return { fit: sandbox.window.JobRoleFit, document: sandbox.document };
}

const text = (n) => [n.textContent, ...(n.children || []).map(text)].filter(Boolean).join('|');
const find = (n, pred) => (pred(n) ? n : (n.children || []).map((c) => find(c, pred)).find(Boolean));

const target = {
  title: 'Senior React Engineer', recognized: true, roles: ['Software engineering'], seniority: 'Senior', score: 45,
  requirements: [
    { label: 'React', kind: 'title', met: false, have: [], options: ['React'] },
    { label: 'A programming language', kind: 'core', met: true, have: ['Python'], options: [] },
    { label: 'Git', kind: 'core', met: true, have: ['Git'], options: [] },
    { label: 'Senior level (5+ years)', kind: 'seniority', met: false, have: ['Mid'], options: [] },
    { label: 'API design', kind: 'common', met: false, have: [], options: ['REST APIs', 'GraphQL', 'gRPC'] },
  ],
  suggestions: [
    { priority: 'high', title: 'Add React', detail: 'The job title names React.' },
    { priority: 'medium', title: 'Show Senior-level experience', detail: 'Senior roles usually ask for 5+ years.' },
    { priority: 'low', title: 'Consider adding nice-to-haves', detail: 'API design.' },
  ],
};

test('requirements split into have / missing / nice to have, with readable chip text', () => {
  const { fit } = load();
  const g = fit.groupRequirements(target.requirements);
  assert.deepEqual([g.have.length, g.missing.length, g.nice.length], [2, 2, 1]);
  assert.equal(fit.chipText(target.requirements[1]), 'A programming language: Python');
  assert.equal(fit.chipText(target.requirements[2]), 'Git');
  assert.equal(fit.fitLabel(85), 'Strong fit');
  assert.equal(fit.fitLabel(45), 'Partial fit');
});

test('the fit card shows the score, three columns and prioritized advice', () => {
  const { fit, document } = load();
  const box = document.createElement('div');
  const heading = document.createElement('h2');
  fit.render(box, heading, target);
  assert.equal(heading.textContent, 'Fit for “Senior React Engineer”');
  const t = text(box);
  assert.match(t, /45\/100\|Partial fit\|Software engineering · Senior/);
  assert.match(t, /You have \(2\)\|✓ A programming language: Python\|✓ Git/);
  assert.match(t, /Missing \(2\)\|✗ React\|✗ Senior level \(5\+ years\)/);
  assert.match(t, /Nice to have \(1\)\|\+ API design/);
  const advice = find(box, (n) => n.tag === 'ol');
  assert.deepEqual(advice.children.map((li) => li.attrs.class), [
    'fit-advice-item priority-high', 'fit-advice-item priority-medium', 'fit-advice-item priority-low']);
  assert.deepEqual(advice.children.map((li) => [li.children[0].attrs.class, text(li.children[0])]), [
    ['status-label status-fail', 'High'], ['status-label status-warn', 'Medium'], ['status-label status-none', 'Low']],
  'quiet dot-plus-word labels, not solid pills');
  assert.equal(find(box, (n) => n.attrs && n.attrs.title === 'Any of: REST APIs, GraphQL, gRPC').tag, 'li');
});

test('an unrecognized title shows only the advice', () => {
  const { fit, document } = load();
  const box = document.createElement('div');
  fit.render(box, document.createElement('h2'), {
    title: 'Barista', recognized: false, roles: [], seniority: '', score: 0, requirements: [],
    suggestions: [{ priority: 'high', title: 'Use a tech job title', detail: 'Try Backend Engineer.' }],
  });
  assert.equal(box.children.length, 1);
  assert.match(text(box), /Use a tech job title/);
});

test('the Resume page has the target job input inside the fit card', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/resume.html'), 'utf8');
  const card = html.slice(html.indexOf('id="target-card"'), html.indexOf('</section>', html.indexOf('id="target-card"')));
  assert.match(card, /<input type="text" id="target-role" maxlength="100"/);
  assert.match(card, /<label for="target-role"><span id="target-label">Add a target job<\/span>/);
  assert.doesNotMatch(html, /id="target-card"[^>]*hidden/, 'shown before an upload so a target can be entered first');
  assert.ok(html.indexOf('/js/roleFit.js') < html.indexOf('/js/resume.js'));
});
