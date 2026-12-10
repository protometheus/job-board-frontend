'use strict';

// Resume tab: how the resume fits the target job title given at upload. The
// backend scores the fit and writes the advice; this module only renders it
// as a score, three columns of chips (have / missing / nice to have) and a
// prioritized list of what to change.

(() => {
  const { el, matchBand, matchIcon, statusLabel } = window.JobUI;

  const PRIORITY_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };
  // Priority dots reuse the ATS status colors: high = red, medium = amber, low = gray.
  const PRIORITY_STATUS = { high: 'fail', medium: 'warn', low: 'none' };

  function fitLabel(score) {
    return { strong: 'Strong fit', good: 'Good fit', fair: 'Partial fit', low: 'Weak fit' }[matchBand(score)] || '';
  }

  /** Splits requirements into what the resume has, what it's missing, and missing nice-to-haves. */
  function groupRequirements(reqs) {
    const groups = { have: [], missing: [], nice: [] };
    for (const r of reqs) {
      if (r.met) groups.have.push(r);
      else if (r.kind === 'common') groups.nice.push(r);
      else groups.missing.push(r);
    }
    return groups;
  }

  /** "A backend language: Go, Python" when met by other names, else the label. */
  function chipText(req) {
    const extra = req.have.filter((h) => h !== req.label);
    return req.met && extra.length ? `${req.label}: ${extra.join(', ')}` : req.label;
  }

  function chipTip(req) {
    if (req.kind === 'title') return 'Named in the job title';
    if (!req.met && req.options.length > 1) return `Any of: ${req.options.join(', ')}`;
    return '';
  }

  function chip(req, kind) {
    const props = { class: `chip chip-${kind === 'missing' ? 'gap' : kind}`, text: `${kind === 'have' ? '✓' : kind === 'missing' ? '✗' : '+'} ${chipText(req)}` };
    const tip = chipTip(req);
    if (tip) props.title = tip;
    return el('li', props);
  }

  function column(title, reqs, kind, empty) {
    const body = reqs.length
      ? el('ul', { class: 'chips' }, reqs.map((r) => chip(r, kind)))
      : el('p', { class: 'muted', text: empty });
    return el('div', { class: `fit-col fit-col-${kind}` }, [el('h3', { text: `${title} (${reqs.length})` }), body]);
  }

  function header(target) {
    const meta = [target.roles.join(' / '), target.seniority].filter(Boolean).join(' · ');
    return el('div', { class: 'ats-score' }, [
      matchIcon(target.score, `Fit ${target.score} out of 100`),
      el('span', { class: 'ats-score-value', text: `${target.score}/100` }),
      el('span', { class: 'fit-label', text: fitLabel(target.score) }),
      el('span', { class: 'muted', text: meta }),
    ]);
  }

  function adviceList(suggestions) {
    return el('ol', { class: 'fit-advice' }, suggestions.map((s) =>
      el('li', { class: `fit-advice-item priority-${s.priority}` }, [
        statusLabel(PRIORITY_STATUS[s.priority] || 'none', PRIORITY_LABEL[s.priority] || s.priority),
        el('div', {}, [el('strong', { text: s.title }), el('p', { text: s.detail })]),
      ])
    ));
  }

  /** Fills the fit card for a target report (never null here). */
  function render(container, heading, target) {
    heading.textContent = `Fit for “${target.title}”`;
    if (!target.recognized) {
      container.replaceChildren(adviceList(target.suggestions));
      return;
    }
    const g = groupRequirements(target.requirements);
    container.replaceChildren(
      header(target),
      el('div', { class: 'fit-columns' }, [
        column('You have', g.have, 'have', 'None of the core requirements yet.'),
        column('Missing', g.missing, 'missing', 'Nothing required is missing.'),
        column('Nice to have', g.nice, 'nice', 'You have all the common extras.'),
      ]),
      el('h3', { text: 'What to change' }),
      adviceList(target.suggestions),
    );
  }

  window.JobRoleFit = { fitLabel, groupRequirements, chipText, render };
})();
