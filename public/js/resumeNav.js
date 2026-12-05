'use strict';

// Resume tab: a sticky row of links to each report card with its score
// ("Keywords 18 · Fit 64/100 · ATS 72/100 · What an ATS sees"), plus Print.

window.JobResumeNav = (() => {
  const { el, matchBand } = window.JobUI;

  /** [href, label, score or null] for each card that is showing. */
  function links(r) {
    if (!r) return [];
    const out = [['#resume-profile', `Keywords (${r.skills.length})`, null]];
    if (r.target) out.push(['#target-card', 'Fit', r.target.recognized ? r.target.score : null]);
    if (r.ats && r.ats.checks.length) {
      out.push(['#ats-report-card', 'ATS report', r.ats.score], ['#ats-view-card', 'What an ATS sees', null]);
    }
    return out;
  }

  function render(nav, r) {
    const items = links(r);
    nav.hidden = items.length === 0;
    if (nav.hidden) return;
    const print = el('button', { type: 'button', class: 'secondary print-button', text: 'Print report' });
    print.addEventListener('click', () => window.print());
    nav.replaceChildren(
      el('ul', {}, items.map(([href, label, score]) => el('li', {}, [
        el('a', { href }, [
          document.createTextNode(label),
          ...(score == null ? [] : [el('span', { class: `nav-score match-${matchBand(score)}`, text: ` ${score}/100` })]),
        ]),
      ]))),
      print
    );
  }

  return { links, render };
})();
