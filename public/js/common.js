'use strict';

// Shared UI helpers for every tab.
// All rendering uses createElement/textContent — never innerHTML — because job
// data comes from third parties and must be treated as untrusted.

window.JobUI = (() => {
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'text') node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of children) node.append(child);
    return node;
  }

  function isHttpsUrl(url) {
    try {
      return new URL(url).protocol === 'https:';
    } catch {
      return false;
    }
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString();
  }

  /**
   * Small round badge with a hover/focus tooltip (pure CSS, text via data-tip).
   * variant 'warn' is an amber "!" (needs attention); 'info' is a blue "↻" (a repost: good to know).
   */
  function warningIcon(tip, variant = 'warn') {
    const info = variant === 'info';
    return el('span', { class: info ? 'warn-icon info' : 'warn-icon', role: 'img', 'aria-label': tip, 'data-tip': tip, text: info ? '↻' : '!' });
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const RING_RADIUS = 7;
  const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

  /** Color band for a 0–100 match score; null (too few skills to judge) is 'none'. */
  function matchBand(score) {
    if (score == null) return 'none';
    if (score >= 80) return 'strong';
    if (score >= 60) return 'good';
    if (score >= 40) return 'fair';
    return 'low';
  }

  function svg(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  }

  /**
   * Resume-match badge: a ring filled in proportion to the score, colored by
   * band (CSS classes, since the CSP forbids inline styles), with the score
   * in a hover/focus tooltip like warningIcon's.
   */
  function matchIcon(score, tip) {
    const ring = svg('svg', { viewBox: '0 0 18 18', width: '18', height: '18', 'aria-hidden': 'true', focusable: 'false' });
    ring.append(svg('circle', { class: 'match-track', cx: '9', cy: '9', r: String(RING_RADIUS) }));
    if (score > 0) {
      const filled = (RING_LENGTH * Math.min(score, 100)) / 100;
      ring.append(svg('circle', {
        class: 'match-fill', cx: '9', cy: '9', r: String(RING_RADIUS),
        'stroke-dasharray': `${filled.toFixed(2)} ${RING_LENGTH.toFixed(2)}`, transform: 'rotate(-90 9 9)',
      }));
    }
    return el('span', { class: `match-icon match-${matchBand(score)}`, role: 'img', 'aria-label': tip, 'data-tip': tip }, [ring]);
  }

  /**
   * A quiet status: a small colored dot plus the word (Resume page ATS checks and fit advice),
   * so the status never rests on color alone. status is pass, warn, fail or none (gray).
   */
  function statusLabel(status, text) {
    return el('span', { class: `status-label status-${status}` }, [
      el('span', { class: 'status-dot', 'aria-hidden': 'true' }),
      document.createTextNode(text),
    ]);
  }

  /** Fills a list with one ring per match band and what it means (Resume and Job Boards tabs). */
  function renderMatchLegend(list) {
    const bands = [
      [90, 'Strong match (80–100)'],
      [70, 'Good match (60–79)'],
      [50, 'Fair match (40–59)'],
      [20, 'Low match (0–39)'],
      [null, 'Not enough skills listed in the job to score'],
    ];
    list.replaceChildren(...bands.map(([score, text]) => el('li', {}, [matchIcon(score, text), document.createTextNode(text)])));
  }

  /**
   * The target job entered on the Resume page, kept in sessionStorage for this browser
   * session so the Job Boards search can default to it. A job title, not resume content.
   */
  const TARGET_KEY = 'oweisia.targetJob';
  const targetJob = {
    get() {
      try {
        return (window.sessionStorage.getItem(TARGET_KEY) || '').slice(0, 100);
      } catch {
        return '';
      }
    },
    set(title) {
      try {
        const t = String(title || '').trim().slice(0, 100);
        if (t) window.sessionStorage.setItem(TARGET_KEY, t);
        else window.sessionStorage.removeItem(TARGET_KEY);
      } catch {
        // Storage unavailable (private mode, disabled): the default stays "software engineer".
      }
    },
  };

  return { el, isHttpsUrl, formatDate, matchBand, matchIcon, warningIcon, statusLabel, renderMatchLegend, targetJob };
})();
