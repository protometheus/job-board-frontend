'use strict';

// The job-title combobox (public/js/titleAutocomplete.js) on a small fake DOM.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const plain = (v) => JSON.parse(JSON.stringify(v));

function fakeDocument() {
  const observers = [];
  class El extends EventTarget {
    constructor(doc, tag) {
      super();
      Object.assign(this, { ownerDocument: doc, tagName: tag.toUpperCase(), nodeType: 1, attrs: {}, childNodes: [], parentNode: null, hidden: false, value: '', id: '', className: '' });
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    detach(n) { if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((c) => c !== n); n.parentNode = this; }
    insertBefore(n, ref) { this.detach(n); this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); notify(n); return n; }
    append(...nodes) { for (const n of nodes) { this.detach(n); this.childNodes.push(n); notify(n); } }
    replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); }
    contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
    matches() { return this.tagName === 'INPUT' && this.attrs['data-autocomplete'] === 'job-title'; }
    querySelectorAll() {
      const out = [];
      const walk = (n) => n.childNodes.forEach((c) => { if (c.nodeType === 1) { if (c.matches()) out.push(c); walk(c); } });
      walk(this);
      return out;
    }
    focus() { this.ownerDocument.activeElement = this; }
    blur() { this.ownerDocument.activeElement = null; this.dispatchEvent(new Event('blur')); }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = [{ nodeType: 3, textContent: v }]; }
  }
  function notify(n) { observers.forEach((fn) => fn([{ addedNodes: [n] }])); }
  const doc = new El(null, '#document');
  doc.ownerDocument = doc;
  doc.createElement = (tag) => new El(doc, tag);
  doc.createTextNode = (t) => ({ nodeType: 3, textContent: t });
  doc.body = doc.createElement('body');
  doc.append(doc.body);
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe() { observers.push(this.fn); }
  }
  return { doc, MutationObserver };
}

/** Loads the module into a page whose body holds the given inputs: [[attribute?]]. */
function load(build = () => {}, fetchImpl = async () => ({ ok: false })) {
  const { doc, MutationObserver } = fakeDocument();
  build(doc);
  const sandbox = { document: doc, MutationObserver, Event, AbortController, setTimeout, clearTimeout, fetch: fetchImpl };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/titleAutocomplete.js'), 'utf8'), sandbox);
  return { TA: sandbox.TitleAutocomplete, doc };
}

function titleInput(doc, parent = doc.body) {
  const input = doc.createElement('input');
  input.setAttribute('data-autocomplete', 'job-title');
  parent.append(input);
  return input;
}

const key = (input, k) => {
  const event = new Event('keydown', { cancelable: true });
  event.key = k;
  input.dispatchEvent(event);
  return event;
};
const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input')); };
const instant = (titles) => ({ request: (q, cb) => cb(titles), cancel() {} });

test('inputs with data-autocomplete="job-title" are wired on load and when added later', () => {
  let first;
  let plainInput;
  const { TA, doc } = load((d) => {
    first = titleInput(d);
    plainInput = d.createElement('input');
    d.body.append(plainInput);
  });
  assert.equal(first.getAttribute('role'), 'combobox');
  assert.equal(first.getAttribute('aria-expanded'), 'false');
  assert.equal(first.getAttribute('autocomplete'), 'off');
  const wrap = first.parentNode;
  assert.equal(wrap.className, 'title-ac');
  const list = wrap.childNodes[1];
  assert.equal(list.getAttribute('role'), 'listbox');
  assert.equal(first.getAttribute('aria-controls'), list.id);
  assert.equal(plainInput.getAttribute('role'), null, 'other inputs are left alone');

  const box = doc.createElement('div');
  const later = titleInput(doc, box);
  doc.body.append(box); // a MutationObserver picks it up
  assert.equal(later.getAttribute('role'), 'combobox');
  assert.notEqual(later.getAttribute('aria-controls'), first.getAttribute('aria-controls'));
  assert.equal(TA.attach(later), TA.attach(later), 'attach is idempotent');
  assert.equal(later.parentNode.parentNode, box, 'wrapped only once');
});

test('keyboard: arrows move the active option, Enter picks without submitting, Escape and Tab close', () => {
  const { TA, doc } = load();
  const input = doc.createElement('input');
  doc.body.append(input);
  const ac = TA.attach(input, { source: instant(['Backend Engineer', 'Senior Backend Engineer']) });
  const page = [];
  input.addEventListener('keydown', (e) => page.push(e.key)); // e.g. Update fit on Enter
  const fired = [];
  input.addEventListener('input', () => fired.push('input'));
  input.addEventListener('change', () => fired.push('change'));
  const list = input.parentNode.childNodes[1];

  input.focus();
  type(input, 'back');
  assert.equal(ac.isOpen(), true);
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(list.childNodes.map((li) => [li.getAttribute('role'), li.textContent]), [['option', 'Backend Engineer'], ['option', 'Senior Backend Engineer']]);
  assert.equal(list.childNodes[1].childNodes[1].tagName, 'MARK');
  assert.equal(list.childNodes[1].childNodes[1].textContent, 'Back');

  assert.equal(key(input, 'ArrowDown').defaultPrevented, true);
  assert.equal(input.getAttribute('aria-activedescendant'), list.childNodes[0].id);
  assert.equal(list.childNodes[0].getAttribute('aria-selected'), 'true');
  key(input, 'ArrowUp');
  assert.equal(ac.active, 1, 'ArrowUp wraps to the last option');
  key(input, 'ArrowDown');
  assert.equal(ac.active, 0, 'ArrowDown wraps to the first');

  fired.length = 0;
  page.length = 0;
  const enter = key(input, 'Enter');
  assert.equal(enter.defaultPrevented, true, 'no form submit');
  assert.equal(input.value, 'Backend Engineer');
  assert.deepEqual(fired, ['input', 'change']);
  assert.deepEqual(page, [], 'the page does not also see the Enter that picked');
  assert.equal(ac.isOpen(), false, 'picking closes and the fired input does not reopen');
  assert.equal(input.getAttribute('aria-activedescendant'), null);

  key(input, 'ArrowDown'); // reopens with the current text
  assert.equal(ac.isOpen(), true);
  page.length = 0;
  const esc = key(input, 'Escape');
  assert.equal(ac.isOpen(), false);
  assert.deepEqual(page, [], 'Escape that closes the list stops there');
  assert.equal(esc.defaultPrevented, true);
  key(input, 'Escape');
  assert.deepEqual(page, ['Escape'], 'a second Escape reaches the page');

  type(input, 'senior');
  key(input, 'Tab');
  assert.equal(ac.isOpen(), false);
  assert.equal(input.value, 'senior', 'Tab keeps the typed text');

  type(input, 'back');
  assert.equal(key(input, 'Enter').defaultPrevented, false, 'Enter with no active option is the page\'s');
});

test('mouse: clicking an option picks it; a click outside or blur closes', () => {
  const { TA, doc } = load();
  const input = doc.createElement('input');
  doc.body.append(input);
  const ac = TA.attach(input, { source: instant(['Data Engineer', 'Data Scientist']) });
  const list = input.parentNode.childNodes[1];
  input.focus();
  type(input, 'data');
  list.childNodes[1].dispatchEvent(new Event('click'));
  assert.equal(input.value, 'Data Scientist');
  assert.equal(ac.isOpen(), false);
  type(input, 'data');
  doc.dispatchEvent(Object.assign(new Event('click'), {}));
  assert.equal(ac.isOpen(), false, 'outside click closes');
  type(input, 'data');
  input.blur();
  assert.equal(ac.isOpen(), false);
  type(input, '');
  assert.equal(ac.isOpen(), false, 'no suggestions while unfocused or empty');
});

test('the source debounces, aborts stale requests, caches per query and fails silently', async () => {
  const { TA } = load();
  const timers = [];
  const calls = [];
  const pending = [];
  const fetchImpl = (url, { signal }) => {
    calls.push({ url, signal });
    return new Promise((resolve) => pending.push(resolve));
  };
  const respond = (i, titles, ok = true) => pending[i]({ ok, status: ok ? 200 : 500, json: async () => ({ titles }) });
  const source = TA.createSource({ fetchImpl, cache: new Map(), setTimer: (fn) => timers.push(fn) && timers.length, clearTimer: (t) => { if (t) timers[t - 1] = null; } });
  const seen = [];
  const report = (titles) => seen.push(plain(titles));

  for (const q of ['b', 'ba', 'Bac ']) source.request(q, report);
  timers.filter(Boolean).forEach((fn) => fn());
  assert.equal(calls.length, 1, 'only the last keystroke fetches');
  assert.equal(calls[0].url, '/api/titles?q=bac&limit=8');

  source.request('back', report); // a newer query while the first is in flight
  assert.equal(calls[0].signal.aborted, true, 'the stale request is aborted');
  timers.filter(Boolean).forEach((fn) => fn());
  respond(0, ['Stale']);
  respond(1, ['Backend Engineer', 7]);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(seen, [['Backend Engineer']], 'only the latest reports, strings only');

  source.request('BACK', report);
  assert.equal(calls.length, 2, 'cached per query, case-insensitively');
  assert.deepEqual(seen.at(-1), ['Backend Engineer']);

  source.request('broken', report);
  timers.filter(Boolean).forEach((fn) => fn());
  respond(2, null, false);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(seen.at(-1), [], 'an API error means no suggestions');
  source.request('broken', report);
  assert.equal(calls.length, 3, 'errors are not cached');
});

test('the match is highlighted at a word start when there is one', () => {
  const { TA } = load();
  assert.deepEqual(plain(TA.highlightParts('Lead Engineer', 'e')), [
    { text: 'Lead ', match: false }, { text: 'E', match: true }, { text: 'ngineer', match: false },
  ]);
  assert.deepEqual(plain(TA.highlightParts('Backend Engineer', 'kend')), [
    { text: 'Bac', match: false }, { text: 'kend', match: true }, { text: ' Engineer', match: false },
  ]);
  assert.deepEqual(plain(TA.highlightParts('Data Engineer', 'sen back')), [{ text: 'Data Engineer', match: false }]);
});

test('both pages mark their job-title inputs and load the module first', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
  const index = read('index.html');
  assert.match(index, /name="q"[^>]*data-autocomplete="job-title"/);
  assert.ok(index.indexOf('/js/titleAutocomplete.js') > 0 && index.indexOf('/js/titleAutocomplete.js') < index.indexOf('/js/boards.js'));
  const resume = read('resume.html');
  assert.match(resume, /id="target-role"[^>]*data-autocomplete="job-title"/);
  assert.ok(resume.indexOf('/js/titleAutocomplete.js') > 0 && resume.indexOf('/js/titleAutocomplete.js') < resume.indexOf('/js/resumeTarget.js'));
  assert.match(read('js/resumeTarget.js'), /TitleAutocomplete\.attach\(input\)/);
  for (const html of [index, resume]) assert.doesNotMatch(html, /style=/);
});
