'use strict';

// Resume tab: the sticky scoreboard. One link per report card with its result
// ("Skills 18 · Fit ● 64/100 · ATS ● 72/100 · ATS view"), plus a quiet Print.
// While printing, collapsed report sections (<details class="print-open">) are
// opened so the paper copy shows them, then restored.

window.JobResumeNav = (() => {
  const { el, matchBand } = window.JobUI;

  /** { href, label, value, score } for each card that is showing; score (or null) colors its dot. */
  function links(r) {
    if (!r) return [];
    const out = [{ href: '#resume-profile', label: 'Skills', value: String(r.skills.length), score: null }];
    if (!r.target) out.push({ href: '#target-card', label: 'Fit', value: 'Add target', score: null });
    else if (!r.target.recognized) out.push({ href: '#target-card', label: 'Fit', value: 'Not scored', score: null });
    else out.push({ href: '#target-card', label: 'Fit', value: `${r.target.score}/100`, score: r.target.score });
    if (r.ats && r.ats.checks.length) {
      out.push(
        { href: '#ats-report-card', label: 'ATS', value: `${r.ats.score}/100`, score: r.ats.score },
        { href: '#ats-view-card', label: 'ATS view', value: '', score: null },
      );
    }
    return out;
  }

  function link({ href, label, value, score }) {
    const parts = [el('span', { class: 'nav-label', text: label })];
    if (score != null) parts.push(el('span', { class: `status-dot match-${matchBand(score)}`, 'aria-hidden': 'true' }));
    if (value) parts.push(el('span', { class: 'nav-value', text: value }));
    return el('li', {}, [el('a', { href }, parts)]);
  }

  function render(nav, r) {
    const items = links(r);
    nav.hidden = items.length === 0;
    if (nav.hidden) return;
    const print = el('button', { type: 'button', class: 'link-button print-button', text: 'Print' });
    print.addEventListener('click', () => window.print());
    nav.replaceChildren(el('ul', {}, items.map(link)), print);
  }

  /** Opens every closed details.print-open for printing; returns a function that closes them again. */
  function openForPrint(root) {
    const closed = [...root.querySelectorAll('details.print-open:not([open])')];
    closed.forEach((d) => { d.open = true; });
    return () => closed.forEach((d) => { d.open = false; });
  }

  function attachPrint(root = document, win = window) {
    let restore = null;
    win.addEventListener('beforeprint', () => { restore = openForPrint(root); });
    win.addEventListener('afterprint', () => {
      if (restore) restore();
      restore = null;
    });
  }

  return { links, render, openForPrint, attachPrint };
})();
