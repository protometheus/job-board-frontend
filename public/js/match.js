'use strict';

// Resume match for job cards: the backend scores each job 0–100 against the
// saved resume (job.match = { score, matched, missing, required?, preferred?,
// level?, yearsRequired?, related? }, or null when there is no resume or the
// job names too few skills). This module turns that into the ring icon's short
// tooltip and the detail panel's full breakdown. Every field past `missing` is
// optional: tracked jobs in localStorage and older responses lack them.

window.JobMatch = (() => {
  const LIST_LIMIT = 4;
  const TIP_LIMIT = 3;
  const LEVELS = { above: 'above yours', below: 'below yours' };
  let hasResume = false;

  function listText(names, limit = LIST_LIMIT) {
    if (names.length <= limit) return names.join(', ');
    return `${names.slice(0, limit).join(', ')} +${names.length - limit} more`;
  }

  /** Reads whether a resume is saved. A failure just hides the icons. */
  async function load() {
    try {
      const res = await fetch('/api/resume');
      hasResume = res.ok;
    } catch {
      hasResume = false;
    }
    return hasResume;
  }

  const lowerSet = (names) => new Set((Array.isArray(names) ? names : []).map((n) => String(n).toLowerCase()));

  /**
   * Splits skill names into [suffix, names] groups: required first, then nice to have,
   * then the rest (suffix ''). Without required/preferred data it is one unlabeled group.
   */
  function bySection(names, m) {
    const required = lowerSet(m.required);
    const preferred = lowerSet(m.preferred);
    const sectionOf = (n) => {
      if (required.has(n.toLowerCase())) return ' (required)';
      if (preferred.has(n.toLowerCase())) return ' (nice to have)';
      return '';
    };
    return [' (required)', ' (nice to have)', '']
      .map((suffix) => [suffix, names.filter((n) => sectionOf(n) === suffix)])
      .filter(([, list]) => list.length);
  }

  /** The match's parts, with skills covered by a substitute taken out of `missing`. */
  function partsOf(m) {
    const related = (Array.isArray(m.related) ? m.related : []).filter((r) => r && r.skill && r.via);
    const covered = lowerSet(related.map((r) => r.skill));
    const required = lowerSet(m.required);
    return {
      matched: m.matched || [],
      missing: (m.missing || []).filter((n) => !covered.has(n.toLowerCase())),
      related: related.map((r) => ({ ...r, required: required.has(r.skill.toLowerCase()) })),
      level: LEVELS[m.level] || '',
      years: m.yearsRequired > 0 ? `Asks ${m.yearsRequired}+ years` : '',
    };
  }

  /** { score, tip } for the card icon; null without a resume (no icon at all). */
  function matchOf(job) {
    if (!hasResume) return null;
    const m = job.match;
    if (!m) return { score: null, tip: 'Resume match: not enough skills listed in this job to score' };
    const p = partsOf(m);
    const tip = [`Resume match ${m.score}/100`];
    if (p.matched.length) tip.push(`you have ${listText(p.matched, TIP_LIMIT)}`);
    for (const [suffix, names] of bySection(p.missing, m)) tip.push(`missing${suffix} ${listText(names, TIP_LIMIT)}`);
    if (p.related.length) tip.push(`partly covered ${listText(p.related.map((r) => r.skill), TIP_LIMIT)}`);
    if (p.level) tip.push(`level ${p.level}`);
    if (p.years) tip.push(p.years.toLowerCase());
    return { score: m.score, tip: tip.join(' · ') };
  }

  /** Detail panel rows: [label, value] pairs with a value. */
  function detailRows(job) {
    const m = hasResume ? job.match : null;
    if (!m) return [];
    const p = partsOf(m);
    return [
      ['Resume match', `${m.score}/100`],
      ...bySection(p.matched, m).map(([suffix, names]) => [`Skills you have${suffix}`, names.join(', ')]),
      ...bySection(p.missing, m).map(([suffix, names]) => [`Skills to add${suffix}`, names.join(', ')]),
      ['Partly covered', p.related.map((r) => `${r.skill}${r.required ? ' (required)' : ''}: partly covered by your ${r.via}`).join(' · ')],
      ['Level', p.level && `${p.level[0].toUpperCase()}${p.level.slice(1)}`],
      ['Experience', p.years],
    ].filter(([, value]) => value);
  }

  return { load, matchOf, detailRows };
})();
