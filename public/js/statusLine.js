'use strict';

// Job Boards tab: the status line under the search ("Showing 25 of 80 jobs"),
// including the one-click fixes when nothing matches.

window.JobStatusLine = (() => {
  const { el } = window.JobUI;

  /**
   * @param {{ statusEl: HTMLElement, maxAgeSelect: HTMLSelectElement, filters: object, picker: object,
   *           maxAgeLabel: () => string, rerun: () => void }} opts  rerun searches again after a fix.
   */
  function create({ statusEl, maxAgeSelect, filters, picker, maxAgeLabel, rerun }) {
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
      statusEl.replaceChildren(`No jobs posted in the ${maxAgeLabel()} match.`, ...fixes.flatMap((b) => [' ', b]));
    }

    function results(body, hiddenCount) {
      if (body.total === 0) return empty();
      const shown = Math.min(body.page * body.pageSize, body.total);
      const hidden = hiddenCount ? ` · ${hiddenCount} hidden` : '';
      statusEl.textContent = `Showing ${shown} of ${body.total}${body.hasMore ? '+' : ''} jobs${hidden}`;
    }

    /** Saved / Applied / Hidden come from this browser, so search filters don't narrow them: say so. */
    function tracked(label, count) {
      const text = count
        ? `${count} ${label} job${count === 1 ? '' : 's'}, newest first. Postings may have closed since.`
        : `No ${label} jobs yet. Open a job and use its buttons (or press s, a or h) to track it.`;
      statusEl.textContent = filters.count() ? `${text} Filters apply to search results, not to ${label} jobs.` : text;
    }

    return { results, tracked };
  }

  return { create };
})();
