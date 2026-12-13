'use strict';

// Display formatting for job cards and details: relative dates and salary text.

window.JobFormat = (() => {
  const DAY_MS = 86400000;

  /** "today", "yesterday", "3 days ago", "2 weeks ago", "5 months ago"; '' when the age is unknown. */
  function relativeDays(days) {
    if (days === null || days === undefined || Number.isNaN(Number(days))) return '';
    const d = Math.max(0, Math.round(Number(days)));
    if (d < 1) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 14) return `${d} days ago`;
    if (d < 60) return `${Math.floor(d / 7)} weeks ago`;
    if (d < 730) return `${Math.floor(d / 30)} months ago`;
    return `${Math.floor(d / 365)} years ago`;
  }

  /** Relative text for an ISO date, measured from now; '' when it isn't a date. */
  function relativeDate(iso, now = Date.now()) {
    const t = new Date(iso).getTime();
    return Number.isNaN(t) ? '' : relativeDays((now - t) / DAY_MS);
  }

  /** The full date for a title attribute ("Dec 3, 2026"); '' when it isn't a date. */
  function fullDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /** One style for every board's salary text: "$120k – $150k", with an en dash and a lowercase k. */
  function salary(text) {
    if (!text) return '';
    return String(text)
      .replace(/\s+/g, ' ')
      .replace(/(\d)\s*K\b/g, '$1k')
      .replace(/([\dk])\s*(?:-|–|—|to)\s*(?=[$€£\d])/gi, '$1 – ')
      .trim();
  }

  return { relativeDays, relativeDate, fullDate, salary };
})();
