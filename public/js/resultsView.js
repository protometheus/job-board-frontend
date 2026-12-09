'use strict';

// A results list plus its detail panel (Job Boards tab). Rendering uses
// createElement/textContent only: job data comes from third parties.

window.JobResultsView = (() => {
  const { el, matchIcon, warningIcon } = window.JobUI;

  const keyOf = (job) => `${job.source}:${job.id}`;

  /**
   * Wire a results list + detail panel.
   * @param {{ list: HTMLElement, detail: HTMLElement, metaOf: (job) => string,
   *           detailRows: (job) => [string, string][], linkOf: (job) => { href: string, label: string } | null,
   *           applyOf?: (job) => { href: string, label: string } | null,
   *           warningOf?: (job) => string | null, noticeOf?: (job) => string | null,
   *           subMetaOf?: (job) => { text: string, kind?: string }[], matchOf?: (job) => { score: number | null, tip: string } | null,
   *           badgesOf?: (job) => string[], cardClassOf?: (job) => string[],
   *           actionsOf?: (job) => HTMLElement[], descriptionOf?: (job) => Node | null,
   *           onOpen?: (job) => void }} opts
   *   warningOf → amber icon + highlighted card; noticeOf → blue icon only; matchOf → resume-match ring first;
   *   badgesOf → small labels after the title ("New", "Saved"); actionsOf → extra detail buttons;
   *   subMetaOf → the small line under the meta, one span per part (class "submeta-<kind>"), joined by " · ".
   */
  function create({
    list, detail, metaOf, detailRows, linkOf, applyOf = () => null, warningOf = () => null, noticeOf = () => null, subMetaOf = () => [],
    matchOf = () => null, badgesOf = () => [], cardClassOf = () => [], actionsOf = () => [], descriptionOf = null, onOpen = () => {},
  }) {
    const cards = new Map(); // job key → card button
    let openKey = null;
    let jobsShown = [];

    function linkButton(cls, link) {
      return el('a', { class: cls, href: link.href, target: '_blank', rel: 'noopener', text: link.label });
    }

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
      if (apply) actions.append(linkButton('button-link apply', apply));
      if (link) actions.append(linkButton(apply ? 'button-link secondary' : 'button-link', link));
      actions.append(...actionsOf(job));
      if (actions.childNodes.length) detail.append(actions);
      if (job.description) {
        // Plain text from the server; textContent + CSS pre-line keeps paragraphs without any HTML.
        const body = descriptionOf ? descriptionOf(job) : null;
        detail.append(el('h3', { text: 'Description' }), body || el('div', { class: 'description', text: job.description }));
      }
      detail.hidden = false;
      detail.scrollTop = 0;
    }

    function cardChildren(job) {
      const warning = warningOf(job);
      const notice = noticeOf(job);
      // Icons lead the title so they're visible at a glance, even on long titles.
      const icons = [];
      const match = matchOf(job);
      if (match) icons.push(matchIcon(match.score, match.tip));
      if (warning) icons.push(warningIcon(warning));
      if (notice) icons.push(warningIcon(notice, 'info'));
      const title = el('div', { class: icons.length ? 'job-title has-icons' : 'job-title' }, icons);
      title.append(document.createTextNode(job.title));
      for (const badge of badgesOf(job)) {
        title.append(el('span', { class: `badge badge-${badge.toLowerCase()}`, text: badge }));
      }
      const children = [title, el('div', { class: 'job-meta', text: metaOf(job) })];
      const sub = subMetaLine(subMetaOf(job));
      if (sub) children.push(sub);
      return children;
    }

    function subMetaLine(parts) {
      const shown = parts.filter((p) => p && p.text);
      if (!shown.length) return null;
      const line = el('div', { class: 'job-submeta' });
      shown.forEach((p, i) => {
        if (i) line.append(document.createTextNode(' · '));
        line.append(el('span', p.kind ? { class: `submeta-${p.kind}`, text: p.text } : { text: p.text }));
      });
      return line;
    }

    function cardClass(job) {
      return ['job-card', warningOf(job) ? 'has-warning' : '', ...cardClassOf(job)].filter(Boolean).join(' ');
    }

    function open(job) {
      list.querySelectorAll('[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      const button = cards.get(keyOf(job));
      if (button) button.setAttribute('aria-pressed', 'true');
      openKey = keyOf(job);
      onOpen(job);
      refresh(job);
      renderDetail(job);
    }

    /** Shows jobs, replacing the list, or adding below it with { append: true } (Load more). */
    function render(jobs, { append = false } = {}) {
      if (!append) {
        list.replaceChildren();
        cards.clear();
        jobsShown = [];
        openKey = null;
        detail.hidden = true;
      }
      for (const job of jobs) {
        const button = el('button', { type: 'button', class: cardClass(job), 'aria-pressed': 'false' }, cardChildren(job));
        button.addEventListener('click', () => open(job));
        cards.set(keyOf(job), button);
        jobsShown.push(job);
        list.append(el('li', {}, [button]));
      }
    }

    /** Redraws one job's card, and the detail panel when it shows that job (after Save, Hide…). */
    function refresh(job, { detail: redrawDetail = false } = {}) {
      const button = cards.get(keyOf(job));
      if (button) {
        button.replaceChildren(...cardChildren(job));
        button.setAttribute('class', cardClass(job));
      }
      if (redrawDetail && openKey === keyOf(job)) renderDetail(job);
    }

    /** Placeholder cards while a new search loads, so the list doesn't jump. */
    function showLoading(count = 5) {
      list.replaceChildren(...Array.from({ length: count }, () =>
        el('li', { class: 'skeleton', 'aria-hidden': 'true' }, [el('div', { class: 'skeleton-line wide' }), el('div', { class: 'skeleton-line' })])
      ));
      cards.clear();
      jobsShown = [];
      openKey = null;
      detail.hidden = true;
    }

    /** The jobs in list order, for keyboard navigation. */
    const jobs = () => jobsShown;
    const openJob = () => jobsShown.find((j) => keyOf(j) === openKey) || null;

    return { render, refresh, open, jobs, openJob, showLoading, cardOf: (job) => cards.get(keyOf(job)) };
  }

  return { create, keyOf };
})();
