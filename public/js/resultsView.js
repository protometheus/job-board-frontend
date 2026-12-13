'use strict';

// A results list plus its detail panel (Job Boards tab). Rendering uses
// createElement/textContent only: job data comes from third parties.

window.JobResultsView = (() => {
  const { el, matchIcon, warningIcon } = window.JobUI;

  const keyOf = (job) => `${job.source}:${job.id}`;

  /**
   * Wire a results list + detail panel.
   * @param {{ list: HTMLElement, detail: HTMLElement, metaOf: (job) => string,
   *           factsOf?: (job) => string[], detailRows?: (job) => [string, string][],
   *           linkOf: (job) => { href: string, label: string } | null,
   *           applyOf?: (job) => { href: string, label: string } | null,
   *           warningOf?: (job) => string | null, noticeOf?: (job) => string | null,
   *           subMetaOf?: (job) => { text: string, kind?: string }[], matchOf?: (job) => { score: number | null, tip: string } | null,
   *           avatarOf?: (job) => Node | null, factsTitleOf?: (job) => string, badgesOf?: (job) => string[], cardClassOf?: (job) => string[],
   *           actionsOf?: (job) => HTMLElement[], descriptionOf?: (job) => Node | null,
   *           onOpen?: (job) => void }} opts
   *   warningOf → amber icon + highlighted card; noticeOf → blue icon only; matchOf → resume-match ring first;
   *   avatarOf → a company-initial avatar leading the card; factsTitleOf → the facts line's title attribute (the full date);
   *   badgesOf → small labels after the title ("New", "Saved"); actionsOf → extra detail buttons;
   *   subMetaOf → the small line under the meta, one span per part (class "submeta-<kind>"), joined by " · ";
   *   factsOf → the detail panel's one-line facts, joined by " · "; detailRows → labelled rows below it (resume match).
   *   The detail's title and actions sit in a header that stays pinned while the description scrolls.
   *   Apply is the one primary button; without it, the "View on" link is.
   *   On narrow screens the panel is a full-screen sheet (detailSheet.js) with a "Back to jobs" button.
   */
  function create({
    list, detail, metaOf, factsOf = () => [], factsTitleOf = () => '', detailRows = () => [], linkOf, applyOf = () => null, warningOf = () => null, noticeOf = () => null, subMetaOf = () => [],
    matchOf = () => null, badgesOf = () => [], avatarOf = () => null, cardClassOf = () => [], actionsOf = () => [], descriptionOf = null, onOpen = () => {},
  }) {
    const cards = new Map(); // job key → card button
    let openKey = null;
    let jobsShown = [];
    const sheet = window.JobDetailSheet.create(detail);

    function linkButton(cls, link) {
      return el('a', { class: cls, href: link.href, target: '_blank', rel: 'noopener', text: link.label });
    }

    function actionsRow(job) {
      const apply = applyOf(job);
      const link = linkOf(job);
      const actions = el('div', { class: 'actions' });
      if (apply) actions.append(linkButton('button-link apply', apply));
      if (link) actions.append(linkButton(apply ? 'button-link secondary' : 'button-link', link));
      actions.append(...actionsOf(job));
      return actions.childNodes.length ? actions : null;
    }

    /** Redraws the panel; keepScroll leaves the reader's place when the same job is redrawn (after Save…). */
    function renderDetail(job, { keepScroll = false } = {}) {
      const action = keepScroll ? focusedAction() : null;
      const close = el('button', { type: 'button', class: 'secondary detail-close', 'data-action': 'close', text: '← Back to jobs' });
      close.addEventListener('click', () => sheet.close());
      const head = el('div', { class: 'detail-head' }, [close, el('h2', { text: job.title })]);
      const actions = actionsRow(job);
      if (actions) head.append(actions);
      detail.replaceChildren(head);
      const warning = warningOf(job);
      if (warning) detail.append(el('p', { class: 'warn-note' }, [warningIcon(warning), document.createTextNode(` ${warning}`)]));
      const notice = noticeOf(job);
      if (notice) {
        detail.append(el('p', { class: 'warn-note info' }, [warningIcon(notice, 'info'), document.createTextNode(` ${notice}`)]));
      }
      const facts = factsOf(job).filter(Boolean);
      if (facts.length) {
        const title = factsTitleOf(job);
        detail.append(el('p', title ? { class: 'detail-facts', title, text: facts.join(' · ') } : { class: 'detail-facts', text: facts.join(' · ') }));
      }
      const rows = detailRows(job).filter(([, v]) => v);
      if (rows.length) detail.append(el('dl', { class: 'detail-rows' }, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])));
      if (job.description) {
        // Plain text from the server; textContent + CSS pre-line keeps paragraphs without any HTML.
        const body = descriptionOf ? descriptionOf(job) : null;
        detail.append(el('h3', { text: 'Description' }), body || el('div', { class: 'description', text: job.description }));
      }
      detail.hidden = false;
      if (!keepScroll) detail.scrollTop = 0;
      const again = action && detail.querySelector(`[data-action="${action}"]`);
      if (again) again.focus();
    }

    /** The data-action of the focused panel control (Back, a Save / Applied / Hide toggle), to refocus it after a redraw. */
    function focusedAction() {
      const active = document.activeElement;
      return active && active.getAttribute && detail.contains(active) ? active.getAttribute('data-action') : null;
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
      const avatar = avatarOf(job);
      return avatar ? [el('div', { class: 'job-card-row' }, [avatar, el('div', { class: 'job-card-body' }, children)])] : children;
    }

    function subMetaLine(parts) {
      const shown = parts.filter((p) => p && p.text);
      if (!shown.length) return null;
      const line = el('div', { class: 'job-submeta' });
      shown.forEach((p, i) => {
        if (i) line.append(document.createTextNode(' · '));
        const props = { text: p.text };
        if (p.kind) props.class = `submeta-${p.kind}`;
        if (p.title) props.title = p.title;
        line.append(el('span', props));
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
      sheet.show(button);
    }

    /** Shows jobs, replacing the list, or adding below it with { append: true } (Load more). */
    function render(jobs, { append = false } = {}) {
      if (!append) {
        list.replaceChildren();
        cards.clear();
        jobsShown = [];
        openKey = null;
        detail.hidden = true;
        sheet.reset();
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
      if (redrawDetail && openKey === keyOf(job)) renderDetail(job, { keepScroll: true });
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
      sheet.reset();
    }

    /** The jobs in list order, for keyboard navigation. */
    const jobs = () => jobsShown;
    const openJob = () => jobsShown.find((j) => keyOf(j) === openKey) || null;

    return { render, refresh, open, jobs, openJob, showLoading, cardOf: (job) => cards.get(keyOf(job)), sheet };
  }

  return { create, keyOf };
})();
