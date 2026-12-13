'use strict';

// Job Boards tab: the one status line under the search ("Showing 25 of 80 jobs"),
// including the one-click fixes when nothing matches. A resume upload message
// ("Resume uploaded: found 12 skills. See your skills") leads the same line as a
// notice, so it stays visible while the search reloads under it.

window.JobStatusLine = (() => {
  const { el } = window.JobUI;

  /**
   * @param {{ statusEl: HTMLElement, maxAgeSelect: HTMLSelectElement, filters: object, picker: object,
   *           maxAgeLabel: () => string, rerun: () => void }} opts  rerun searches again after a fix.
   */
  function create({ statusEl, maxAgeSelect, filters, picker, maxAgeLabel, rerun }) {
    let notice = [];
    let current = [];

    function draw() {
      const gap = notice.length && current.length ? [' · '] : [];
      statusEl.replaceChildren(...notice, ...gap, ...current);
    }

    /** The search part of the line: text and nodes (links, fix buttons). */
    function set(...parts) {
      current = parts;
      draw();
    }

    /** The resume upload part, kept until the next upload message replaces it. */
    function setNotice(...parts) {
      notice = parts;
      draw();
    }

    function fixButton(text, fix) {
      const button = el('button', { type: 'button', class: 'link-button', text });
      button.addEventListener('click', () => {
        fix();
        rerun();
      });
      return button;
    }

    /** "No jobs" with one-click ways out: a longer window, no filters, every board. */
    function empty() {
      const fixes = [];
      const i = maxAgeSelect.selectedIndex;
      if (i < maxAgeSelect.options.length - 1) {
        const next = maxAgeSelect.options[i + 1];
        fixes.push(fixButton(`Widen to ${next.text.toLowerCase()}`, () => { maxAgeSelect.value = next.value; }));
      }
      if (filters.count()) fixes.push(fixButton('Clear filters', () => filters.clear()));
      if (picker.selected().length < picker.all().length) fixes.push(fixButton('Search all boards', () => picker.select(null)));
      set('No jobs match. Try removing a filter or widening the date range.', ...fixes.flatMap((b) => [' ', b]));
    }

    function results(body, hiddenCount) {
      if (body.total === 0) return empty();
      const shown = Math.min(body.page * body.pageSize, body.total);
      const hidden = hiddenCount ? ` · ${hiddenCount} hidden` : '';
      set(`Showing ${shown} of ${body.total}${body.hasMore ? '+' : ''} jobs${hidden}`);
    }

    /** Saved / Applied / Hidden come from this browser, so search filters don't narrow them: say so. */
    function tracked(label, count) {
      const text = count
        ? `${count} ${label} job${count === 1 ? '' : 's'}, newest first. Postings may have closed since.`
        : `No ${label} jobs yet. Open a job and use its buttons (or press s, a or h) to track it.`;
      set(filters.count() ? `${text} Filters apply to search results, not to ${label} jobs.` : text);
    }

    /** A failed request: the message with a Retry button. */
    function failed(message, retry) {
      set(message, ' ', window.JobErrorState.retryButton(retry));
    }

    return { set, notice: setNotice, results, tracked, failed };
  }

  return { create };
})();
