'use strict';

// Job Boards tab keyboard shortcuts: j / k (or ↓ / ↑ on a card) move between
// jobs, s / a / h toggle Saved / Applied / Hidden on the open job, / jumps
// to the search box and ? opens the shortcuts popover. Escape closes the narrow-screen
// job sheet. Keys typed into a field are left alone.

window.JobKeyboard = (() => {
  const TRACK_KEYS = { s: 'saved', a: 'applied', h: 'hidden' };

  function typing(target) {
    return target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
  }

  /** The job after (step 1) or before (step -1) the open one; the first job when none is open. */
  function neighbor(jobs, open, step) {
    if (!jobs.length) return null;
    const i = open ? jobs.indexOf(open) : -1;
    if (i < 0) return jobs[0];
    return jobs[Math.min(jobs.length - 1, Math.max(0, i + step))];
  }

  /**
   * @param {{ view: object, search: HTMLInputElement, shortcuts: HTMLDetailsElement,
   *           onTrack: (job, state: string) => void }} opts
   */
  function attach({ view, search, shortcuts, onTrack }) {
    function move(step) {
      const job = neighbor(view.jobs(), view.openJob(), step);
      if (!job) return;
      view.open(job);
      const card = view.cardOf(job);
      // In the narrow-screen sheet focus stays on its Back button; closing it returns to the card.
      if (card && !view.sheet.isOpen()) {
        card.focus();
        card.scrollIntoView({ block: 'nearest' });
      }
    }

    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      if (document.querySelector('details.dropdown[open]')) return;
      const onCard = event.target.classList && event.target.classList.contains('job-card');
      const key = event.key;
      if (key === 'Escape') {
        if (!view.sheet.isOpen()) return;
        event.preventDefault();
        view.sheet.close();
      } else if (key === '/') {
        event.preventDefault();
        search.focus();
        search.select();
      } else if (key === '?') {
        event.preventDefault();
        shortcuts.open = true;
        shortcuts.querySelector('summary').focus();
      } else if (key === 'j' || (onCard && key === 'ArrowDown')) {
        event.preventDefault();
        move(1);
      } else if (key === 'k' || (onCard && key === 'ArrowUp')) {
        event.preventDefault();
        move(-1);
      } else if (key in TRACK_KEYS && view.openJob()) {
        event.preventDefault();
        onTrack(view.openJob(), TRACK_KEYS[key]);
      }
    });
  }

  return { attach, neighbor };
})();
