'use strict';

// Shared UI helpers for every tab.
// All rendering uses createElement/textContent — never innerHTML — because job
// data comes from third parties and must be treated as untrusted.

window.JobUI = (() => {
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) node.append(child);
    return node;
  }

  function isHttpsUrl(url) {
    try {
      return new URL(url).protocol === 'https:';
    } catch {
      return false;
    }
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString();
  }

  /**
   * Small "!" badge with a hover/focus tooltip (pure CSS, text via data-tip).
   * variant 'warn' is amber (needs attention); 'info' is blue (good to know).
   */
  function warningIcon(tip, variant = 'warn') {
    const cls = variant === 'info' ? 'warn-icon info' : 'warn-icon';
    return el('span', { class: cls, role: 'img', 'aria-label': tip, 'data-tip': tip, text: '!' });
  }

  /**
   * Wire a results list + detail panel.
   * @param {{ list: HTMLElement, detail: HTMLElement, metaOf: (job) => string,
   *           detailRows: (job) => [string, string][], linkOf: (job) => { href: string, label: string } | null,
   *           applyOf?: (job) => { href: string, label: string } | null,
   *           warningOf?: (job) => string | null, noticeOf?: (job) => string | null,
   *           subMetaOf?: (job) => string }} opts
   *   warningOf → amber icon + highlighted card; noticeOf → blue icon only.
   */
  function createResultsView({
    list, detail, metaOf, detailRows, linkOf, applyOf = () => null, warningOf = () => null, noticeOf = () => null, subMetaOf = () => '',
  }) {
    function renderDetail(job) {
      detail.replaceChildren();
      const dl = el('dl');
      for (const [label, value] of detailRows(job).filter(([, v]) => v)) {
        dl.append(el('dt', { text: label }), el('dd', { text: value }));
      }
      detail.append(el('h2', { text: job.title }));
      const warning = warningOf(job);
      if (warning) detail.append(el('p', { class: 'warn-note' }, [warningIcon(warning), document.createTextNode(` ${warning}`)]));
      const notice = noticeOf(job);
      if (notice) {
        detail.append(el('p', { class: 'warn-note info' }, [warningIcon(notice, 'info'), document.createTextNode(` ${notice}`)]));
      }
      detail.append(dl);
      const apply = applyOf(job);
      const link = linkOf(job);
      const actions = el('div', { class: 'actions' });
      if (apply) actions.append(el('a', { class: 'button-link apply', href: apply.href, target: '_blank', rel: 'noopener', text: apply.label }));
      if (link) {
        const cls = apply ? 'button-link secondary' : 'button-link';
        actions.append(el('a', { class: cls, href: link.href, target: '_blank', rel: 'noopener', text: link.label }));
      }
      if (actions.childNodes.length) detail.append(actions);
      if (job.description) {
        // Plain text from the server; textContent + CSS pre-line keeps paragraphs without any HTML.
        detail.append(
          el('h3', { text: 'Description' }),
          el('div', { class: 'description', text: job.description })
        );
      }
      detail.hidden = false;
      detail.scrollTop = 0;
    }

    /** Shows jobs, replacing the list, or adding below it with { append: true } (Load more). */
    function render(jobs, { append = false } = {}) {
      if (!append) {
        list.replaceChildren();
        detail.hidden = true;
      }
      for (const job of jobs) {
        const warning = warningOf(job);
        const notice = noticeOf(job);
        // Icons lead the title so they're visible at a glance, even on long titles.
        const icons = [];
        if (warning) icons.push(warningIcon(warning));
        if (notice) icons.push(warningIcon(notice, 'info'));
        const title = el('div', { class: icons.length ? 'job-title has-icons' : 'job-title' }, icons);
        title.append(document.createTextNode(job.title));
        const children = [title, el('div', { class: 'job-meta', text: metaOf(job) })];
        const sub = subMetaOf(job);
        if (sub) children.push(el('div', { class: 'job-submeta', text: sub }));
        const button = el(
          'button',
          { type: 'button', class: warning ? 'job-card has-warning' : 'job-card', 'aria-pressed': 'false' },
          children
        );
        button.addEventListener('click', () => {
          list.querySelectorAll('[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
          button.setAttribute('aria-pressed', 'true');
          renderDetail(job);
        });
        list.append(el('li', {}, [button]));
      }
    }

    return { render };
  }

  return { el, isHttpsUrl, formatDate, createResultsView };
})();
