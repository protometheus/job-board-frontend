'use strict';

// Every <details class="dropdown"> on the page (job boards, More filters)
// closes on a click outside it or on Escape, and opening one closes the others.

window.JobDropdowns = (() => {
  /** Closes each open dropdown that doesn't contain target; returns the ones it closed. */
  function closeOutside(dropdowns, target) {
    const closed = dropdowns.filter((d) => d.open && !d.contains(target));
    closed.forEach((d) => {
      d.open = false;
    });
    return closed;
  }

  function attach(root = document) {
    const all = () => [...root.querySelectorAll('details.dropdown')];
    root.addEventListener('click', (event) => closeOutside(all(), event.target));
    // Focus moving out (Tab) counts as leaving too, so keyboard users don't leave a menu hanging open.
    root.addEventListener('focusin', (event) => closeOutside(all(), event.target));
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const open = all().filter((d) => d.open);
      open.forEach((d) => {
        d.open = false;
      });
      if (open.length) open[0].querySelector('summary').focus();
    });
    // Opening one dropdown closes the others ("toggle" doesn't bubble, so listen on each).
    for (const d of all()) {
      d.addEventListener('toggle', () => {
        if (d.open) all().filter((o) => o !== d && o.open).forEach((o) => { o.open = false; });
      });
    }
  }

  return { attach, closeOutside };
})();
