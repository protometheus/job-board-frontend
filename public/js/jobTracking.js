'use strict';

// Job Boards tab: the Save / Mark applied / Hide buttons in the detail panel,
// the badges and card styles they lead to, and the Show menu's counts.
// The data itself is js/tracker.js.

window.JobTrackingUI = (() => {
  const { el } = window.JobUI;

  // [state, button label, label while active, card badge]
  const BUTTONS = [
    ['saved', '☆ Save', '★ Saved', 'Saved'],
    ['applied', 'Mark applied', '✓ Applied', 'Applied'],
    ['hidden', 'Hide', 'Unhide', 'Hidden'],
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

    /** The three toggle buttons; onChange(job) runs after a change so the page can redraw. */
    function actionsOf(job, onChange) {
      const state = tracker.stateOf(job);
      return BUTTONS.map(([s, label, active]) => {
        const on = state === s;
        const button = el('button', { type: 'button', class: 'secondary track-button', 'aria-pressed': String(on), text: on ? active : label });
        button.addEventListener('click', () => {
          tracker.set(job, on ? null : s);
          onChange(job);
        });
        return button;
      });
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

    return { badgesOf, cardClassOf, actionsOf, toggle, updateViewOptions };
  }

  return { create, VIEW_LABELS };
})();
