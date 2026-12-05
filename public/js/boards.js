'use strict';

// Job Boards tab: searches public job board APIs (US-only, remote-friendly).
// The server caches each search; sorting and the age filter re-read it. There is
// no total cap: "Load more" asks for the next page, and the server reads more
// from the boards only when the loaded jobs run out.
// "Refresh" empties that cache and searches again for fresh results.
// The search lives in the URL (js/searchState.js); Saved / Applied / Hidden
// jobs live on this browser (js/tracker.js).

(() => {
  const { el, isHttpsUrl, formatDate } = window.JobUI;
  const { matchOf, detailRows: matchRows, load: loadResume } = window.JobMatch;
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
  const { maxAge: maxAgeSelect, sort: sortSelect, view: viewSelect } = form.elements;

  function ageText(job) {
    if (job.ageDays === null || job.ageDays === undefined) return '';
    if (job.ageDays < 1) return 'today';
    // Round so 4.7 days reads "5d ago": it should look as close to the limit as it is.
    return `${Math.round(job.ageDays)}d ago`;
  }

  function maxAgeLabel() {
    return maxAgeSelect.options[maxAgeSelect.selectedIndex].text.replace(/^Past /, '').toLowerCase();
  }

  const picker = window.JobBoardPicker.create({
    dropdown: document.getElementById('boards-dropdown'),
    box: document.getElementById('sources'),
    label: document.getElementById('boards-label'),
    onChange: () => startSearch(),
  });

  /** After Save / Applied / Hide: redraw the card and the open detail, and the Show menu's counts. */
  function onTracked(job) {
    view.refresh(job, { detail: true });
    tracking.updateViewOptions(viewSelect);
  }

  const view = window.JobResultsView.create({
    list: document.getElementById('job-list'),
    detail: document.getElementById('job-detail'),
    metaOf: (job) => [job.company, job.location].filter(Boolean).join(' · '),
    // Everything is remote-friendly, so only call out Hybrid.
    subMetaOf: (job) =>
      [job.workplaceType === 'Hybrid' ? 'Hybrid' : '', job.salary, ageText(job), job.sourceName].filter(Boolean).join(' · '),
    warningOf: (job) =>
      job.nearMaxAge
        ? `Posted ${ageText(job)}, near your "${maxAgeLabel()}" limit. It may already be filled or closed.`
        : null,
    // Blue "!" for jobs posted on more than one occasion (reposts are counted server-side).
    noticeOf: (job) => {
      if (!(job.repostCount > 0)) return null;
      const last = new Date(job.lastRepostedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      return `Reposted ${job.repostCount} time${job.repostCount === 1 ? '' : 's'} · last reposted ${last}`;
    },
    detailRows: (job) => [
      ['Company', job.company],
      ['Location', job.location],
      ['Workplace', job.workplaceType],
      ['Salary', job.salary],
      ['Posted', formatDate(job.postedAt)],
      ['Source', job.sourceName],
      ...matchRows(job),
    ],
    // Tracked jobs are stored without a match score; show no ring rather than "not enough skills".
    matchOf: (job) => ('match' in job ? matchOf(job) : null),
    badgesOf: tracking.badgesOf,
    cardClassOf: tracking.cardClassOf,
    actionsOf: (job) => tracking.actionsOf(job, onTracked),
    descriptionOf: (job) => window.JobHighlight.render(job.description, job.match),
    onOpen: (job) => tracker.markOpened(job),
    // Boards require a direct link back to the original posting, crediting them by name.
    applyOf: (job) => (isHttpsUrl(job.applyUrl) ? { href: job.applyUrl, label: 'Apply' } : null),
    linkOf: (job) => (isHttpsUrl(job.url) ? { href: job.url, label: `View on ${job.sourceName}` } : null),
  });

  // The query is fixed when "Search" is pressed; filter, sort and page changes reuse it.
  let activeQuery = null;
  let currentPage = 1;
  let requestSeq = 0;

  function setBusy(busy) {
    form.setAttribute('aria-busy', String(busy));
    refreshButton.disabled = busy;
    loadMoreButton.disabled = busy;
  }

  /** Mirrors the search into the URL, so a reload or bookmark restores it. */
  function syncUrl() {
    const state = {
      q: form.elements.q.value.trim(), location: form.elements.location.value.trim(),
      maxAge: maxAgeSelect.value, sort: sortSelect.value, view: viewSelect.value, sources: picker.selected(),
    };
    history.replaceState(null, '', `${location.pathname}${searchState.toSearch(state, picker.all())}`);
  }

  function statusText(body, hiddenCount) {
    if (body.total === 0) return `No jobs posted in the ${maxAgeLabel()}. Try a longer window, broader keywords or more boards.`;
    const shown = Math.min(body.page * body.pageSize, body.total);
    const hidden = hiddenCount ? ` · ${hiddenCount} hidden` : '';
    return `Showing ${shown} of ${body.total}${body.hasMore ? '+' : ''} jobs${hidden}`;
  }

  let hiddenCount = 0;

  async function load(page = 1) {
    if (!activeQuery) return;
    if (viewSelect.value !== 'all') return showTracked();
    syncUrl();
    const seq = ++requestSeq; // ignore responses from superseded requests
    const params = new URLSearchParams({ ...activeQuery, sort: sortSelect.value, maxAge: maxAgeSelect.value, page: String(page) });
    const more = page > 1;
    statusEl.textContent = more ? 'Loading more…' : 'Searching…';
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
      statusEl.textContent = statusText(body, hiddenCount);
    } catch (err) {
      if (seq !== requestSeq) return;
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
    const label = window.JobTrackingUI.VIEW_LABELS[state].toLowerCase();
    statusEl.textContent = jobs.length
      ? `${jobs.length} ${label} job${jobs.length === 1 ? '' : 's'}, newest first. Postings may have closed since.`
      : `No ${label} jobs yet. Open a job and use its buttons to track it.`;
  }

  function startSearch() {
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

  /** "Best match" is offered only with a resume; without one it falls back to relevance. */
  function setMatchSort(hasResume) {
    const option = sortSelect.querySelector('option[value="match"]');
    option.hidden = !hasResume;
    option.disabled = !hasResume;
    if (!hasResume && sortSelect.value === 'match') sortSelect.value = 'relevance';
  }

  /** Restores the search from the URL: form fields now, the boards once they're listed. */
  const initial = searchState.fromSearch(location.search);
  function applyInitialFields() {
    form.elements.q.value = initial.q;
    form.elements.location.value = initial.location;
    for (const [select, value] of [[maxAgeSelect, initial.maxAge], [sortSelect, initial.sort], [viewSelect, initial.view]]) {
      if ([...select.options].some((o) => o.value === value)) select.value = value;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (viewSelect.value !== 'all') viewSelect.value = 'all'; // a new search shows its results
    startSearch();
  });
  // Age, sort and view changes apply immediately.
  maxAgeSelect.addEventListener('change', () => load(1));
  sortSelect.addEventListener('change', () => load(1));
  viewSelect.addEventListener('change', () => load(1));
  refreshButton.addEventListener('click', refresh);
  loadMoreButton.addEventListener('click', () => load(currentPage + 1));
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
      setMatchSort(await loadResume());
      load(1);
    },
  });

  // Initial search on landing, once we know whether to show resume-match icons.
  applyInitialFields();
  tracking.updateViewOptions(viewSelect);
  Promise.all([
    picker.load().then(() => picker.select(initial.sources)),
    loadResume().then((has) => {
      resumeUpload.setLabel(resumeButton, has);
      setMatchSort(has);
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
