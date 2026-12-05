'use strict';

// Job Boards tab: searches public job board APIs (US-only, remote-friendly).
// The server caches each search; sorting and filters re-read it. There is no
// total cap: "Load more" asks for the next page, and the server reads more
// from the boards only when the loaded jobs run out.
// "Refresh" empties that cache and searches again for fresh results.
// The search lives in the URL (js/searchState.js); Saved / Applied / Hidden
// jobs live on this browser (js/tracker.js); cards are set up in js/jobCards.js.

(() => {
  const { el } = window.JobUI;
  const { load: loadResume } = window.JobMatch;
  const resumeUpload = window.JobResumeUpload;
  const searchState = window.JobSearchState;
  const tracker = window.JobTracker.default();
  const tracking = window.JobTrackingUI.create(tracker);

  const form = document.getElementById('search-form');
  const statusEl = document.getElementById('status');
  const refreshButton = document.getElementById('refresh');
  const loadMoreBox = document.getElementById('load-more');
  const loadMoreButton = loadMoreBox.querySelector('button');
  const resumeButton = document.getElementById('resume-upload');
  const resumeStatus = document.getElementById('resume-upload-status');
  const gapsPanel = document.getElementById('skill-gaps');
  const matchKey = document.getElementById('match-key');
  const { maxAge: maxAgeSelect, sort: sortSelect, view: viewSelect } = form.elements;
  let hasResume = false;

  const maxAgeLabel = () => maxAgeSelect.options[maxAgeSelect.selectedIndex].text.replace(/^Past /, '').toLowerCase();

  const picker = window.JobBoardPicker.create({
    dropdown: document.getElementById('boards-dropdown'),
    box: document.getElementById('sources'),
    label: document.getElementById('boards-label'),
    onChange: () => startSearch(),
    onRetry: () => refresh(),
  });
  const filters = window.JobFilters.create({
    form, label: document.getElementById('filters-label'), chips: document.getElementById('active-filters'), onChange: () => load(1),
  });

  /** After Save / Applied / Hide: redraw the card and the open detail, and the Show menu's counts. */
  function onTracked(job) {
    view.refresh(job, { detail: true });
    tracking.updateViewOptions(viewSelect);
  }

  const status = window.JobStatusLine.create({
    statusEl, maxAgeSelect, filters, picker, maxAgeLabel, rerun: () => startSearch(),
  });

  const view = window.JobCards.create({
    list: document.getElementById('job-list'), detail: document.getElementById('job-detail'), tracker, tracking,
    maxAgeLabel, hasResume: () => hasResume, onTracked, onStatus: (text) => { statusEl.textContent = text; },
  });

  // The query is fixed when "Search" is pressed; filter, sort and page changes reuse it.
  let activeQuery = null;
  let currentPage = 1;
  let requestSeq = 0;
  let hiddenCount = 0;

  function setBusy(busy) {
    form.setAttribute('aria-busy', String(busy));
    refreshButton.disabled = busy;
    loadMoreButton.disabled = busy;
  }

  /** Mirrors the search into the URL, so a reload or bookmark restores it. */
  function syncUrl() {
    const state = {
      q: form.elements.q.value.trim(), location: form.elements.location.value.trim(),
      maxAge: maxAgeSelect.value, sort: sortSelect.value, view: viewSelect.value, sources: picker.selected(), ...filters.state(),
    };
    history.replaceState(null, '', `${location.pathname}${searchState.toSearch(state, picker.all())}`);
  }

  async function load(page = 1) {
    if (viewSelect.value !== 'all') return showTracked();
    if (!activeQuery) return;
    syncUrl();
    const seq = ++requestSeq; // ignore responses from superseded requests
    const params = new URLSearchParams({
      ...activeQuery, ...filters.params(), sort: sortSelect.value, maxAge: maxAgeSelect.value, page: String(page),
    });
    const more = page > 1;
    statusEl.textContent = more ? 'Loading more…' : 'Searching…';
    if (!more) view.showLoading();
    setBusy(true);
    try {
      const res = await fetch(`/api/boards/search?${params}`);
      const body = await res.json().catch(() => ({}));
      if (seq !== requestSeq) return;
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);

      // A clamped page (nothing new was found) adds nothing, so nothing repeats.
      if (!more || body.page === page) {
        const hidden = body.jobs.filter((j) => tracker.stateOf(j) === 'hidden');
        hiddenCount = (more ? hiddenCount : 0) + hidden.length;
        view.render(body.jobs.filter((j) => !hidden.includes(j)), { append: more });
        tracker.markSeen(body.jobs);
      }
      currentPage = body.page;
      picker.renderCounts(body.sources);
      loadMoreBox.hidden = !body.hasMore;
      window.JobSkillGaps.render(gapsPanel, view.jobs());
      status.results(body, hiddenCount);
    } catch (err) {
      if (seq !== requestSeq) return;
      if (!more) view.render([]);
      statusEl.textContent = `Search failed: ${err.message}`;
      console.error(err);
    } finally {
      if (seq === requestSeq) setBusy(false);
    }
  }

  /** Saved / Applied / Hidden: jobs from this browser, no search needed. */
  function showTracked() {
    requestSeq++; // drop any search still in flight
    setBusy(false);
    syncUrl();
    const state = viewSelect.value;
    const jobs = tracker.list(state);
    view.render(jobs);
    loadMoreBox.hidden = true;
    gapsPanel.hidden = true;
    status.tracked(window.JobTrackingUI.VIEW_LABELS[state].toLowerCase(), jobs.length);
  }

  function startSearch() {
    if (viewSelect.value !== 'all') return showTracked(); // tracked views need no boards
    const sources = picker.selected();
    if (sources.length === 0) {
      statusEl.textContent = 'Select at least one job board.';
      return;
    }
    activeQuery = { q: form.elements.q.value.trim(), location: form.elements.location.value.trim(), sources: sources.join(',') };
    load(1);
  }

  /** Empty the server cache, then search again so every board is queried fresh. */
  async function refresh() {
    setBusy(true);
    statusEl.textContent = 'Refreshing…';
    try {
      const res = await fetch('/api/cache/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) throw await window.JobBoardPicker.responseError(res);
      startSearch();
    } catch (err) {
      statusEl.textContent = `Refresh failed: ${err.message}`;
      setBusy(false);
      console.error(err);
    }
  }

  /** With a resume: offer "Best match" and show the ring legend; without one, fall back to relevance. */
  function setResume(has) {
    hasResume = has;
    resumeUpload.setLabel(resumeButton, has);
    const option = sortSelect.querySelector('option[value="match"]');
    option.hidden = !has;
    option.disabled = !has;
    if (!has && sortSelect.value === 'match') sortSelect.value = 'relevance';
    matchKey.hidden = !has;
  }

  /** Restores the search from the URL: form fields now, the boards once they're listed. */
  const initial = searchState.fromSearch(location.search);
  function applyInitialFields() {
    form.elements.q.value = initial.q;
    form.elements.location.value = initial.location;
    for (const [select, value] of [[maxAgeSelect, initial.maxAge], [sortSelect, initial.sort], [viewSelect, initial.view]]) {
      if ([...select.options].some((o) => o.value === value)) select.value = value;
    }
    filters.apply(initial);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (viewSelect.value !== 'all') viewSelect.value = 'all'; // a new search shows its results
    startSearch();
  });
  // Age, sort and view changes apply immediately.
  for (const select of [maxAgeSelect, sortSelect, viewSelect]) select.addEventListener('change', () => load(1));
  refreshButton.addEventListener('click', refresh);
  loadMoreButton.addEventListener('click', () => load(currentPage + 1));
  window.JobDropdowns.attach();
  window.JobKeyboard.attach({ view, search: form.elements.q, onTrack: (job, state) => tracking.toggle(job, state, onTracked) });
  window.JobUI.renderMatchLegend(document.getElementById('match-legend'));
  // Uploading a resume re-scores the results: reload them with match rings.
  resumeUpload.attach({
    button: resumeButton,
    input: document.getElementById('resume-upload-file'),
    onStatus: (text) => {
      resumeStatus.hidden = false;
      resumeStatus.replaceChildren(text);
    },
    onUploaded: async () => {
      resumeStatus.append(' ', el('a', { href: '/resume', text: 'See your skills' }));
      setResume(await loadResume());
      load(1);
    },
  });

  // Initial search on landing, once we know whether to show resume-match icons.
  applyInitialFields();
  tracking.updateViewOptions(viewSelect);
  Promise.all([
    picker.load().then(() => picker.select(initial.sources)),
    loadResume().then((has) => {
      setResume(has);
      if (has && initial.sort === 'match') sortSelect.value = 'match';
    }),
  ])
    .then(startSearch)
    .catch((err) => {
      // A network error means this app's own server is down; otherwise show the
      // server's message (e.g. the job search backend being unavailable).
      statusEl.textContent =
        err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load job boards: ${err.message}`;
      console.error(err);
    });
})();
