'use strict';

// Job Boards tab: the Save / Applied / Hide toggles in the detail panel,
// the badges and card styles they lead to, and the view tabs' counts.
// The data itself is js/tracker.js.

window.JobTrackingUI = (() => {
  const { el } = window.JobUI;

  // [state, toggle label, label while pressed, card badge, keyboard shortcut]
  const BUTTONS = [
    ['saved', '☆ Save', '★ Saved', 'Saved', 's'],
    ['applied', 'Applied', '✓ Applied', 'Applied', 'a'],
    ['hidden', 'Hide', 'Hidden', 'Hidden', 'h'],
  ];

  const VIEW_LABELS = { all: 'All', saved: 'Saved', applied: 'Applied', hidden: 'Hidden' };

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
          type: 'button', class: 'track-toggle', 'aria-pressed': String(on), 'aria-keyshortcuts': key, 'data-action': s,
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

    /** The view tabs ("All", "Saved 3", …): their counts, and which one is pressed. */
    function updateViewTabs(tabs, current) {
      const counts = tracker.counts();
      for (const tab of tabs) {
        const view = tab.dataset.view;
        const n = counts[view];
        const parts = n === undefined ? [] : [' ', el('span', { class: 'view-count', text: String(n) })];
        tab.replaceChildren(VIEW_LABELS[view], ...parts);
        tab.setAttribute('aria-pressed', String(view === current));
      }
    }

    /** The view tabs' state: set(view) marks one (unknown views fall back to All); a click runs onSelect(view). */
    function viewTabs(tabs, onSelect) {
      let current = 'all';
      const update = () => updateViewTabs(tabs, current);
      function set(value) {
        current = tabs.some((t) => t.dataset.view === value) ? value : 'all';
        update();
      }
      for (const tab of tabs) {
        tab.addEventListener('click', () => {
          set(tab.dataset.view);
          onSelect(current);
        });
      }
      return { current: () => current, set, update };
    }

    return { badgesOf, cardClassOf, toggleGroup, toggle, updateViewTabs, viewTabs };
  }

  return { create, VIEW_LABELS };
})();
