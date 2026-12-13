'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS_DIR = path.join(__dirname, '..', '..', 'public', 'js');

function node(tag) {
  const self = {
    tag, attrs: {}, childNodes: [], _text: '',
    setAttribute(k, v) { self.attrs[k] = String(v); },
    getAttribute: (k) => self.attrs[k],
    append(...c) { self.childNodes.push(...c); },
    replaceChildren(...c) { self.childNodes = c; },
    addEventListener() {}, focus() {}, querySelectorAll: () => [],
    classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
    get textContent() { return self._text; },
    set textContent(v) { self._text = String(v); },
  };
  return self;
}

/** The clock the goldens run on, so "11 days ago" never drifts. */
const NOW = Date.parse('2026-12-13T12:00:00Z');
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
}

/** Runs public/js files (after common.js) in a sandbox with a recording fake DOM and a fixed clock. */
function loadPublic(files, { resumeSaved = false } = {}) {
  const sandbox = {
    document: { body: node('body'), createElement: node, createElementNS: (_ns, tag) => node(tag), createTextNode: (t) => ({ textNode: String(t) }), addEventListener() {} },
    URL, URLSearchParams, Date: FixedDate, fetch: async () => ({ ok: resumeSaved, status: resumeSaved ? 200 : 404 }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  sandbox.window = sandbox;
  for (const file of ['common.js', 'format.js', 'avatar.js', 'errorState.js', ...files]) {
    vm.runInNewContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), sandbox);
  }
  return sandbox.window;
}

/** Locale dates and per-run numbers would make a golden flaky. */
const stable = (s) => s.replace(/\b\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\b/g, '<date>');

/** An indented outline of a node tree: tag, attributes and text, no scripts or styles. */
function outline(root, depth = 0) {
  const pad = '  '.repeat(depth);
  if (root.textNode !== undefined) return `${pad}"${stable(root.textNode)}"`;
  const attrs = Object.entries(root.attrs).map(([k, v]) => ` ${k}="${stable(v)}"`).join('');
  const lines = [`${pad}<${root.tag}${attrs}>${root._text ? ` ${JSON.stringify(stable(root._text))}` : ''}`];
  for (const child of root.childNodes) lines.push(outline(child, depth + 1));
  return lines.join('\n');
}

module.exports = { loadPublic, node, outline };
