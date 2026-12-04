'use strict';

// Resume match for job cards: the backend scores each job 0–100 against the
// saved resume (job.match = { score, matched, missing }, or null when there is
// no resume or the job names too few skills). This module turns that into the
// ring icon's tooltip and the detail panel rows.

window.JobMatch = (() => {
  const LIST_LIMIT = 4;
  let hasResume = false;

  function listText(names) {
    if (names.length <= LIST_LIMIT) return names.join(', ');
    return `${names.slice(0, LIST_LIMIT).join(', ')} +${names.length - LIST_LIMIT} more`;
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

  /** { score, tip } for the card icon; null without a resume (no icon at all). */
  function matchOf(job) {
    if (!hasResume) return null;
    const m = job.match;
    if (!m) return { score: null, tip: 'Resume match: not enough skills listed in this job to score' };
    const parts = [`Resume match ${m.score}/100`];
    if (m.matched.length) parts.push(`you have ${listText(m.matched)}`);
    if (m.missing.length) parts.push(`missing ${listText(m.missing)}`);
    return { score: m.score, tip: parts.join(' · ') };
  }

  /** Detail panel rows; empty values are dropped by the view. */
  function detailRows(job) {
    const m = hasResume ? job.match : null;
    if (!m) return [];
    return [
      ['Resume match', `${m.score}/100`],
      ['Skills you have', m.matched.join(', ')],
      ['Skills to add', m.missing.join(', ')],
    ];
  }

  return { load, matchOf, detailRows };
})();
