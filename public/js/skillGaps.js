'use strict';

// Job Boards tab: the skills the loaded jobs ask for most that your resume
// doesn't list ("Kubernetes · 14 of 25 jobs"). Counts come from each job's
// match.missing, which the backend computes; nothing is guessed here.

window.JobSkillGaps = (() => {
  const { el } = window.JobUI;
  const TOP = 6;

  /** [{ name, count }] most-missed first (ties by name), and how many jobs were scored. */
  function tally(jobs) {
    const counts = new Map();
    let scored = 0;
    for (const job of jobs) {
      if (!job.match) continue;
      scored += 1;
      for (const name of new Set(job.match.missing)) counts.set(name, (counts.get(name) || 0) + 1);
    }
    const top = [...counts].map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { top, scored };
  }

  /** The collapsed one-liner: "6 skills these jobs want that you lack". */
  function summary(count) {
    return `${count} skill${count === 1 ? '' : 's'} these jobs want that you lack`;
  }

  /**
   * Fills the panel (a <details>, collapsed until opened; it stays open or closed
   * across reloads), or hides it when fewer than 3 jobs are scored or nothing is missing twice.
   */
  function render(panel, jobs) {
    const { top, scored } = tally(jobs);
    const shown = top.filter((s) => s.count >= 2).slice(0, TOP);
    panel.hidden = scored < 3 || shown.length === 0;
    if (panel.hidden) return;
    panel.replaceChildren(
      el('summary', { text: summary(shown.length) }),
      el('ul', { class: 'chips' }, shown.map((s) => el('li', { class: 'chip chip-gap', text: `${s.name} · ${s.count} of ${scored} jobs` }))),
      el('p', { class: 'muted' }, [
        document.createTextNode('Already have one? '),
        el('a', { href: '/resume#resume-profile', text: 'Add it to your resume skills' }),
        document.createTextNode(' so matches count it.'),
      ])
    );
  }

  return { tally, summary, render };
})();
