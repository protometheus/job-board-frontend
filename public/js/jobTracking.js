'use strict';

// Job Boards tab: the Save / Applied / Hide toggles in the detail panel,
// the badges and card styles they lead to, and the Show menu's counts.
// The data itself is js/tracker.js.

window.JobTrackingUI = (() => {
  const { el } = window.JobUI;

  // [state, toggle label, label while pressed, card badge, keyboard shortcut]
  const BUTTONS = [
    ['saved', '☆ Save', '★ Saved', 'Saved', 's'],
    ['applied', 'Applied', '✓ Applied', 'Applied', 'a'],
    ['hidden', 'Hide', 'Hidden', 'Hidden', 'h'],
  ];

  const VIEW_LABELS = { all: 'All results', saved: 'Saved', applied: 'Applied', hidden: 'Hidden' };

  /** @param {ReturnType<typeof window.JobTracker.create>} tracker */
  function create(tracker) {
    function badgesOf(job) {
      const state = tracker.stateOf(job);
      const badges = BUTTONS.filter(([s]) => s === state).map(([, , , badge]) => badge);
      if (tracker.isNew(job)) badges.unshift('New');
      return badges;
    }

    function cardClassOf(job) {
      return [tracker.isOpened(job) ? 'is-opened' : '', tracker.stateOf(job) === 'hidden' ? 'is-hidden' : ''].filter(Boolean);
    }

    /** The three compact toggles, grouped; onChange(job) runs after a change so the page can redraw. */
    function toggleGroup(job, onChange) {
      const state = tracker.stateOf(job);
      const buttons = BUTTONS.map(([s, label, active, badge, key]) => {
        const on = state === s;
        const button = el('button', {
          type: 'button', class: 'track-toggle', 'aria-pressed': String(on), 'aria-keyshortcuts': key,
          title: `${badge} (${key})`, text: on ? active : label,
        });
        button.addEventListener('click', () => {
          tracker.set(job, on ? null : s);
          onChange(job);
        });
        return button;
      });
      return el('div', { class: 'track-group', role: 'group', 'aria-label': 'Track this job' }, buttons);
    }

    /** Turns a state on, or off when the job already has it (keyboard s / a / h). */
    function toggle(job, state, onChange) {
      tracker.set(job, tracker.stateOf(job) === state ? null : state);
      onChange(job);
    }

    /** "Saved (3)" etc. on the Show menu's options. */
    function updateViewOptions(select) {
      const counts = tracker.counts();
      for (const option of select.options) {
        const n = counts[option.value];
        option.textContent = n === undefined ? VIEW_LABELS[option.value] : `${VIEW_LABELS[option.value]} (${n})`;
      }
    }

    return { badgesOf, cardClassOf, toggleGroup, toggle, updateViewOptions };
  }

  return { create, VIEW_LABELS };
})();
