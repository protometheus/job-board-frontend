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

  function isHttpsUrl(url, { host } = {}) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && (!host || parsed.hostname === host);
    } catch {
      return false;
    }
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString();
  }

  /** Small "!" badge with a hover/focus tooltip (pure CSS, text via data-tip). */
  function warningIcon(tip) {
    return el('span', { class: 'warn-icon', role: 'img', 'aria-label': tip, 'data-tip': tip, text: '!' });
  }

  /**
   * Wire a results list + detail panel.
   * @param {{ list: HTMLElement, detail: HTMLElement, metaOf: (job) => string,
   *           detailRows: (job) => [string, string][], linkOf: (job) => { href: string, label: string } | null,
   *           warningOf?: (job) => string | null, subMetaOf?: (job) => string }} opts
   */
  function createResultsView({ list, detail, metaOf, detailRows, linkOf, warningOf = () => null, subMetaOf = () => '' }) {
    function renderDetail(job) {
      detail.replaceChildren();
      const dl = el('dl');
      for (const [label, value] of detailRows(job).filter(([, v]) => v)) {
        dl.append(el('dt', { text: label }), el('dd', { text: value }));
      }
      detail.append(el('h2', { text: job.title }));
      const warning = warningOf(job);
      if (warning) detail.append(el('p', { class: 'warn-note' }, [warningIcon(warning), document.createTextNode(` ${warning}`)]));
      detail.append(dl);
      const link = linkOf(job);
      if (link) {
        detail.append(
          el('a', { class: 'button-link', href: link.href, target: '_blank', rel: 'noopener', text: link.label })
        );
      }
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

    function render(jobs) {
      list.replaceChildren();
      detail.hidden = true;
      for (const job of jobs) {
        const warning = warningOf(job);
        // The icon leads the title so it's visible at a glance, even on long titles.
        const title = el('div', { class: 'job-title' }, warning ? [warningIcon(warning)] : []);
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
