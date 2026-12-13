'use strict';

// Job Boards tab: searches public job board APIs (US-only, remote-friendly).
// The server caches each search; sorting and filters re-read it. There is no
// total cap: "Load more" asks for the next page, and the server reads more
// from the boards only when the loaded jobs run out.
// "↻" (next to the status line) empties that cache and searches again for fresh results.
// The All / Saved / Applied / Hidden tabs above the list pick what it shows.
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
  const refreshButton = document.getElementById('refresh');
  const loadMoreBox = document.getElementById('load-more');
  const loadMoreButton = loadMoreBox.querySelector('button');
  const resumeButton = document.getElementById('resume-upload');
  const gapsPanel = document.getElementById('skill-gaps');
  const matchHelp = document.getElementById('match-help');
  const { maxAge: maxAgeSelect, sort: sortSelect } = form.elements;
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

  // All reuses the last search; when the page opened on a tracked view, All runs the first one.
  const viewTabs = tracking.viewTabs([...document.querySelectorAll('#view-tabs [data-view]')], () => {
    if (activeQuery) load(1);
    else startSearch();
  });

  /** After Save / Applied / Hide: redraw the card and the open detail, and the view tabs' counts. */
  function onTracked(job) {
    view.refresh(job, { detail: true });
    viewTabs.update();
  }

  const status = window.JobStatusLine.create({
    statusEl: document.getElementById('status'), maxAgeSelect, filters, picker, maxAgeLabel, rerun: () => startSearch(),
  });

  const view = window.JobCards.create({
    list: document.getElementById('job-list'), detail: document.getElementById('job-detail'), tracker, tracking,
    maxAgeLabel, hasResume: () => hasResume, onTracked, onStatus: (text) => status.set(text),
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
      maxAge: maxAgeSelect.value, sort: sortSelect.value, view: viewTabs.current(), sources: picker.selected(), ...filters.state(),
    };
    history.replaceState(null, '', `${location.pathname}${searchState.toSearch(state, picker.all())}`);
  }

  async function load(page = 1) {
    if (viewTabs.current() !== 'all') return showTracked();
    if (!activeQuery) return;
    syncUrl();
    const seq = ++requestSeq; // ignore responses from superseded requests
    const params = new URLSearchParams({
      ...activeQuery, ...filters.params(), sort: sortSelect.value, maxAge: maxAgeSelect.value, page: String(page),
    });
    const more = page > 1;
    status.set(more ? 'Loading more…' : 'Searching…');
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
      status.failed(`Search failed: ${err.message}.`, () => load(page));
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
    const state = viewTabs.current();
    const jobs = tracker.list(state);
    view.render(jobs);
    loadMoreBox.hidden = true;
    gapsPanel.hidden = true;
    status.tracked(window.JobTrackingUI.VIEW_LABELS[state].toLowerCase(), jobs.length);
  }

  function startSearch() {
    if (viewTabs.current() !== 'all') return showTracked(); // tracked views need no boards
    const sources = picker.selected();
    if (sources.length === 0) {
      status.set('Select at least one job board.');
      return;
    }
    activeQuery = { q: form.elements.q.value.trim(), location: form.elements.location.value.trim(), sources: sources.join(',') };
    load(1);
  }

  /** Empty the server cache, then search again so every board is queried fresh. */
  async function refresh() {
    setBusy(true);
    status.set('Refreshing…');
    try {
      const res = await fetch('/api/cache/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!res.ok) throw await window.JobBoardPicker.responseError(res);
      startSearch();
    } catch (err) {
      status.failed(`Refresh failed: ${err.message}.`, refresh);
      setBusy(false);
      console.error(err);
    }
  }

  /** With a resume: offer "Best match" and its "?" ring legend next to Sort; without one, fall back to relevance. */
  function setResume(has) {
    hasResume = has;
    resumeUpload.setLabel(resumeButton, has);
    const option = sortSelect.querySelector('option[value="match"]');
    option.hidden = !has;
    option.disabled = !has;
    if (!has && sortSelect.value === 'match') sortSelect.value = 'relevance';
    matchHelp.hidden = !has;
    if (!has) matchHelp.open = false;
  }

  /** Restores the search from the URL: form fields now, the boards once they're listed. */
  // With no q in the URL, search for the target job entered on the Resume page this session.
  const initial = searchState.fromSearch(location.search, { q: window.JobUI.targetJob.get() });
  function applyInitialFields() {
    form.elements.q.value = initial.q;
    form.elements.location.value = initial.location;
    for (const [select, value] of [[maxAgeSelect, initial.maxAge], [sortSelect, initial.sort]]) {
      if ([...select.options].some((o) => o.value === value)) select.value = value;
    }
    viewTabs.set(initial.view);
    filters.apply(initial);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    viewTabs.set('all'); // a new search shows its results
    startSearch();
  });
  // Age and sort changes apply immediately.
  for (const select of [maxAgeSelect, sortSelect]) select.addEventListener('change', () => load(1));
  refreshButton.addEventListener('click', refresh);
  window.JobCopyLink.attach(document.getElementById('copy-link'));
  loadMoreButton.addEventListener('click', () => load(currentPage + 1));
  window.JobDropdowns.attach();
  window.JobKeyboard.attach({
    view,
    search: form.elements.q,
    shortcuts: document.getElementById('shortcuts-help'),
    onTrack: (job, state) => tracking.toggle(job, state, onTracked),
  });
  window.JobUI.renderMatchLegend(document.getElementById('match-legend'));
  // Uploading a resume re-scores the results: reload them with match rings.
  // Its messages lead the status line, so the search status shows beside them.
  let uploadText = '';
  resumeUpload.attach({
    button: resumeButton,
    input: document.getElementById('resume-upload-file'),
    onStatus: (text) => {
      uploadText = text;
      status.notice(text);
    },
    onUploaded: async () => {
      status.notice(uploadText, ' ', el('a', { href: '/resume', text: 'See your skills' }));
      setResume(await loadResume());
      load(1);
    },
  });

  // Initial search on landing, once we know whether to show resume-match icons.
  applyInitialFields();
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
      status.failed(err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load job boards: ${err.message}.`, () => window.location.reload());
      console.error(err);
    });
})();
