'use strict';

// Job tracking on this browser: Saved / Applied / Hidden jobs, which jobs you
// have opened, and which you have seen in results (to mark new ones).
// Everything lives in localStorage; it holds job postings only (public data
// from the boards), never resume content.

window.JobTracker = (() => {
  const KEY = 'jobTracker.v1';
  const STATES = ['saved', 'applied', 'hidden'];
  const MAX_TRACKED = 300;
  // Descriptions are cut to this length so 300 tracked jobs stay well inside localStorage's ~5 MB.
  const MAX_DESCRIPTION = 6000;
  const MAX_KEYS = 3000;
  // Kept with a tracked job so the Saved view can show it without a search. Match scores go stale, so they're left out.
  const FIELDS = ['id', 'source', 'sourceName', 'title', 'company', 'location', 'workplaceType', 'postedAt', 'salary', 'url', 'applyUrl', 'description'];

  const keyOf = (job) => `${job.source}:${job.id}`;

  /** @param {Storage | null} storage  localStorage, or null when it's unavailable (nothing persists then). */
  function create(storage) {
    const data = read();
    // Jobs seen before this page load: anything else is new (but not on a first visit, when everything would be).
    const seenBefore = new Set(data.seen);
    const firstVisit = seenBefore.size === 0;

    function read() {
      try {
        const d = JSON.parse((storage && storage.getItem(KEY)) || '{}');
        return { jobs: d.jobs && typeof d.jobs === 'object' ? d.jobs : {}, seen: Array.isArray(d.seen) ? d.seen : [], opened: Array.isArray(d.opened) ? d.opened : [] };
      } catch {
        return { jobs: {}, seen: [], opened: [] };
      }
    }

    function write() {
      try {
        if (storage) storage.setItem(KEY, JSON.stringify(data));
      } catch {
        // Full or blocked storage: tracking just doesn't persist.
      }
    }

    function remember(list, key) {
      if (list.includes(key)) return false;
      list.push(key);
      if (list.length > MAX_KEYS) list.splice(0, list.length - MAX_KEYS);
      return true;
    }

    const stateOf = (job) => (data.jobs[keyOf(job)] || {}).state || null;

    /** Sets saved / applied / hidden, or clears it with null. The oldest entries go past MAX_TRACKED. */
    function set(job, state) {
      const key = keyOf(job);
      delete data.jobs[key];
      if (STATES.includes(state)) {
        const snapshot = Object.fromEntries(FIELDS.filter((f) => job[f] != null).map((f) => [f, job[f]]));
        if (typeof snapshot.description === 'string') snapshot.description = snapshot.description.slice(0, MAX_DESCRIPTION);
        data.jobs[key] = { state, at: Date.now(), job: snapshot };
        const keys = Object.keys(data.jobs).sort((a, b) => data.jobs[a].at - data.jobs[b].at);
        for (const old of keys.slice(0, Math.max(0, keys.length - MAX_TRACKED))) delete data.jobs[old];
      }
      write();
    }

    /** Tracked jobs in one state, most recent first. */
    function list(state) {
      return Object.values(data.jobs)
        .filter((t) => t.state === state)
        .sort((a, b) => b.at - a.at)
        .map((t) => t.job);
    }

    const counts = () => Object.fromEntries(STATES.map((s) => [s, list(s).length]));

    function markSeen(jobs) {
      let changed = false;
      for (const job of jobs) changed = remember(data.seen, keyOf(job)) || changed;
      if (changed) write();
    }

    function markOpened(job) {
      if (remember(data.opened, keyOf(job))) write();
    }

    const isNew = (job) => !firstVisit && !seenBefore.has(keyOf(job));
    const isOpened = (job) => data.opened.includes(keyOf(job));

    return { STATES, stateOf, set, list, counts, markSeen, markOpened, isNew, isOpened };
  }

  function browserStorage() {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  return { create, keyOf, default: () => create(browserStorage()) };
})();
