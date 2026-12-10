'use strict';

// The Job Boards search in the page URL (?q=…&sources=…), so a reload keeps it
// and it can be bookmarked. Defaults are left out to keep the URL short.

window.JobSearchState = (() => {
  const DEFAULTS = {
    q: 'software engineer', location: '', maxAge: '30', sort: 'relevance', view: 'all',
    remote: 'any', salary: 'any', level: '', exclude: '',
  };
  const LIMITS = { q: 100, location: 100, level: 40, exclude: 1700 };

  /** Search string ("?q=go") for a state; sources are left out when every board is selected. */
  function toSearch(state, allSources) {
    const params = new URLSearchParams();
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      if (state[key] != null && state[key] !== fallback) params.set(key, state[key]);
    }
    const sources = state.sources || [];
    if (sources.length && sources.length !== allSources.length) params.set('sources', sources.join(','));
    const s = params.toString();
    return s ? `?${s}` : '';
  }

  /**
   * State from a search string; anything missing or too long takes its default. sources is null for "all".
   * overrides replaces defaults for this visit (e.g. q from the Resume page's target job); the URL still wins.
   */
  function fromSearch(search, overrides = {}) {
    const params = new URLSearchParams(search);
    const state = {};
    for (const [key, base] of Object.entries(DEFAULTS)) {
      const fallback = overrides[key] || base;
      const v = params.get(key);
      state[key] = v != null && v.length <= (LIMITS[key] || 20) ? v : fallback;
    }
    const sources = params.get('sources');
    state.sources = sources ? sources.split(',').filter(Boolean) : null;
    return state;
  }

  return { DEFAULTS, toSearch, fromSearch };
})();
