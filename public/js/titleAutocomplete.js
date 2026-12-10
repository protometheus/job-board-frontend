'use strict';

// Job-title autocomplete: every <input data-autocomplete="job-title"> becomes an
// ARIA 1.2 combobox with suggestions from GET /api/titles. Inputs on the page are
// wired on load, and ones added later by a MutationObserver (or attach(input)).
// Requests are debounced, stale ones aborted, results cached per query, and an
// API error just means no suggestions. Picking one fires input and change, so
// existing handlers see it; it never submits a form.

window.TitleAutocomplete = (() => {
  const SELECTOR = 'input[data-autocomplete="job-title"]';
  const DEBOUNCE_MS = 150;
  const LIMIT = 8;
  const sharedCache = new Map();
  const attached = new WeakMap();
  let nextId = 0;

  const isWordChar = (ch) => /[\p{L}\p{N}]/u.test(ch);

  /** Splits text around the first case-insensitive match of query, preferring a word start. */
  function highlightParts(text, query) {
    const q = query.trim().toLowerCase();
    const lower = text.toLowerCase();
    let at = -1;
    for (let i = lower.indexOf(q); q && i >= 0; i = lower.indexOf(q, i + 1)) {
      if (at < 0) at = i;
      if (i === 0 || !isWordChar(lower[i - 1])) { at = i; break; }
    }
    if (at < 0) return [{ text, match: false }];
    return [
      { text: text.slice(0, at), match: false },
      { text: text.slice(at, at + q.length), match: true },
      { text: text.slice(at + q.length), match: false },
    ].filter((p) => p.text);
  }

  /** A debounced, cached suggestion source; only the latest request reports. */
  function createSource({ fetchImpl = (...a) => window.fetch(...a), cache = sharedCache, delay = DEBOUNCE_MS,
    setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
    let timer = null;
    let controller = null;
    let seq = 0;

    function cancel() {
      seq += 1;
      clearTimer(timer);
      if (controller) controller.abort();
      controller = null;
    }

    function request(query, onResult) {
      cancel();
      const id = seq;
      const key = query.trim().replace(/\s+/g, ' ').toLowerCase();
      if (cache.has(key)) return onResult(cache.get(key));
      timer = setTimer(async () => {
        const ctrl = new AbortController();
        controller = ctrl;
        let titles = [];
        try {
          const res = await fetchImpl(`/api/titles?q=${encodeURIComponent(key)}&limit=${LIMIT}`, { signal: ctrl.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const body = await res.json();
          titles = Array.isArray(body && body.titles) ? body.titles.filter((t) => typeof t === 'string') : [];
          cache.set(key, titles);
        } catch {
          titles = []; // no suggestions on any failure
        }
        if (controller === ctrl) controller = null;
        if (id === seq) onResult(titles);
      }, delay);
    }

    return { request, cancel };
  }

  /** Turns one input into a combobox; safe to call again on the same input. */
  function attach(input, { source = createSource() } = {}) {
    if (attached.has(input)) return attached.get(input);
    const api = {};
    attached.set(input, api); // before moving the input, which an observer may report
    const doc = input.ownerDocument;
    const listId = `title-ac-${++nextId}`;
    const wrap = doc.createElement('span');
    wrap.className = 'title-ac';
    input.parentNode.insertBefore(wrap, input);
    wrap.append(input);
    const list = doc.createElement('ul');
    list.id = listId;
    list.className = 'title-ac-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Job title suggestions');
    list.hidden = true;
    wrap.append(list);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', listId);
    input.setAttribute('autocomplete', 'off');

    let items = [];
    let active = -1;
    let picking = false;

    function setActive(i) {
      active = i;
      list.childNodes.forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
      if (i >= 0) {
        input.setAttribute('aria-activedescendant', `${listId}-${i}`);
        if (list.childNodes[i].scrollIntoView) list.childNodes[i].scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    }

    function close() {
      items = [];
      list.replaceChildren();
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      setActive(-1);
    }

    function show(titles, query) {
      if (doc.activeElement !== input || !titles.length) return close();
      items = titles;
      list.replaceChildren(...titles.map((title, i) => {
        const li = doc.createElement('li');
        li.id = `${listId}-${i}`;
        li.setAttribute('role', 'option');
        for (const part of highlightParts(title, query)) {
          if (!part.match) { li.append(doc.createTextNode(part.text)); continue; }
          const mark = doc.createElement('mark');
          mark.textContent = part.text;
          li.append(mark);
        }
        li.addEventListener('click', () => pick(i));
        return li;
      }));
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      setActive(-1);
    }

    function suggest() {
      source.request(input.value, (titles) => show(titles, input.value));
    }

    function pick(i) {
      input.value = items[i];
      close();
      source.cancel();
      picking = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      picking = false;
      input.focus();
    }

    const isOpen = () => !list.hidden;

    input.addEventListener('input', () => {
      if (picking) return;
      if (!input.value.trim()) { source.cancel(); return close(); }
      suggest();
    });

    // Capture, so a pick or close runs before the page's own Enter / Escape handlers.
    input.addEventListener('keydown', (event) => {
      const stop = () => { event.preventDefault(); event.stopImmediatePropagation(); };
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen()) return suggest();
        const last = items.length - 1;
        if (event.key === 'ArrowDown') setActive(active < last ? active + 1 : 0);
        else setActive(active > 0 ? active - 1 : last);
      } else if (event.key === 'Enter' && isOpen() && active >= 0) {
        stop();
        pick(active);
      } else if (event.key === 'Escape' && isOpen()) {
        stop();
        source.cancel();
        close();
      } else if (event.key === 'Tab') {
        source.cancel();
        close();
      }
    }, true);

    input.addEventListener('blur', () => { source.cancel(); close(); });
    // Keep focus in the input while clicking an option.
    list.addEventListener('mousedown', (event) => event.preventDefault());
    doc.addEventListener('click', (event) => { if (isOpen() && !wrap.contains(event.target)) close(); });

    return Object.defineProperties(Object.assign(api, { close, isOpen }), {
      items: { get: () => items },
      active: { get: () => active },
    });
  }

  /** Attaches to every matching input in root (the root itself included). */
  function attachAll(root, opts) {
    if (root.matches && root.matches(SELECTOR)) attach(root, opts);
    if (root.querySelectorAll) root.querySelectorAll(SELECTOR).forEach((input) => attach(input, opts));
  }

  /** Wires inputs added to root later. */
  function observe(root) {
    const observer = new MutationObserver((records) => {
      for (const r of records) r.addedNodes.forEach((node) => { if (node.nodeType === 1) attachAll(node); });
    });
    observer.observe(root, { childList: true, subtree: true });
    return observer;
  }

  const doc = window.document;
  if (doc && doc.querySelectorAll && doc.body && typeof MutationObserver === 'function') {
    attachAll(doc);
    observe(doc.body);
  }

  return { attach, attachAll, observe, createSource, highlightParts, SELECTOR };
})();
