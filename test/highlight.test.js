'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load() {
  const node = (tag) => ({ tag, attrs: {}, childNodes: [], setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.childNodes.push(...c); }, set textContent(v) { this.text = v; } });
  const sandbox = { document: { createElement: node, createElementNS: (_ns, t) => node(t), createTextNode: (t) => ({ text: t }) }, URL };
  sandbox.window = sandbox;
  for (const file of ['common.js', 'highlight.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), sandbox);
  }
  return sandbox.window.JobHighlight;
}

test('skills are marked as whole words; longer names win', () => {
  const { segments } = load();
  const runs = plain(segments('We use JavaScript, Go and kubernetes. Go-getters welcome; no Java.', ['Go', 'JavaScript'], ['Kubernetes', 'Java']));
  const marked = runs.filter((r) => r.kind).map((r) => [r.text, r.kind]);
  assert.deepEqual(marked, [['JavaScript', 'have'], ['Go', 'have'], ['kubernetes', 'gap'], ['Go', 'have'], ['Java', 'gap']]);
  assert.equal(runs.map((r) => r.text).join(''), 'We use JavaScript, Go and kubernetes. Go-getters welcome; no Java.', 'no text is lost');
});

test('short names match their case only; symbols stay part of a name', () => {
  const { segments } = load();
  const marked = (text, names) => plain(segments(text, names, [])).filter((r) => r.kind).map((r) => r.text);
  assert.deepEqual(marked('Let us go. Go is fun.', ['Go']), ['Go']);
  assert.deepEqual(marked('C# and C++ but not C#x', ['C#', 'C++']), ['C#', 'C++']);
});

test('render gives nothing to replace the plain description without a match or a hit', () => {
  const { render } = load();
  assert.equal(render('Go and AWS', null), null);
  assert.equal(render('Gardening', { matched: ['Go'], missing: [] }), null);
  const out = render('Go and AWS', { matched: ['Go'], missing: ['AWS'] });
  const body = out.childNodes[1];
  assert.deepEqual(body.childNodes.map((n) => [n.tag || 'text', n.text]), [['mark', 'Go'], ['text', ' and '], ['mark', 'AWS']]);
});

test('a gap a similar resume skill partly covers gets its own mark and key entry', () => {
  const { render } = load();
  const out = render('MySQL and Kafka', { matched: [], missing: ['MySQL', 'Kafka'], related: [{ skill: 'MySQL', via: 'PostgreSQL' }] });
  const [key, body] = out.childNodes;
  const marks = body.childNodes.filter((n) => n.tag === 'mark').map((n) => [n.text, n.attrs.class, n.attrs.title]);
  assert.deepEqual(marks, [['MySQL', 'skill-related', 'Partly covered by your PostgreSQL'], ['Kafka', 'skill-gap', undefined]]);
  assert.equal(key.childNodes.at(-1).attrs.class, 'skill-related');
  const plainKey = render('Kafka', { matched: [], missing: ['Kafka'] }).childNodes[0];
  assert.ok(!plainKey.childNodes.some((n) => n.attrs && n.attrs.class === 'skill-related'), 'no key entry without substitutes');
});
