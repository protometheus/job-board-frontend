'use strict';

// Job Boards tab: searches public job board APIs (US-only, remote-friendly).
// The server caches each search; sorting and the age filter re-read it. There is
// no total cap: "Load more" asks for the next page, and the server reads more
// from the boards only when the loaded jobs run out.
// "Refresh" empties that cache and searches again for fresh results.

(() => {
  const { el, isHttpsUrl, formatDate, createResultsView } = window.JobUI;
  const { matchOf, detailRows: matchRows, load: loadResume } = window.JobMatch;
  const resumeUpload = window.JobResumeUpload;

  const form = document.getElementById('search-form');
  const sourcesBox = document.getElementById('sources');
  const dropdown = document.getElementById('boards-dropdown');
  const boardsLabel = document.getElementById('boards-label');
  const statusEl = document.getElementById('status');
  const refreshButton = document.getElementById('refresh');
  const loadMoreBox = document.getElementById('load-more');
  const loadMoreButton = loadMoreBox.querySelector('button');
  const resumeButton = document.getElementById('resume-upload');
  const resumeStatus = document.getElementById('resume-upload-status');

  function ageText(job) {
    if (job.ageDays === null || job.ageDays === undefined) return '';
    if (job.ageDays < 1) return 'today';
    // Round so 4.7 days reads "5d ago": it should look as close to the limit as it is.
    return `${Math.round(job.ageDays)}d ago`;
  }

  function maxAgeLabel() {
    const select = form.elements.maxAge;
    return select.options[select.selectedIndex].text.replace(/^Past /, '').toLowerCase();
  }

  const view = createResultsView({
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
    matchOf,
    // Boards require a direct link back to the original posting, crediting them by name.
    applyOf: (job) => (isHttpsUrl(job.applyUrl) ? { href: job.applyUrl, label: 'Apply' } : null),
    linkOf: (job) => (isHttpsUrl(job.url) ? { href: job.url, label: `View on ${job.sourceName}` } : null),
  });

  // The query is fixed when "Search" is pressed; filter, sort and page changes reuse it.
  let activeQuery = null;
  let currentPage = 1;
  let requestSeq = 0;

  function checkboxes() {
    return [...sourcesBox.querySelectorAll('input[type="checkbox"]')];
  }

  function selectedSources() {
    return checkboxes().filter((c) => c.checked).map((c) => c.value);
  }

  /** Dropdown button text: "All job boards (5)", "3 of 5 job boards", or the single board's name. */
  function updateBoardsLabel() {
    const boxes = checkboxes();
    const selected = boxes.filter((c) => c.checked);
    if (selected.length === boxes.length) boardsLabel.textContent = `All job boards (${boxes.length})`;
    else if (selected.length === 0) boardsLabel.textContent = 'No job boards selected';
    else if (selected.length === 1) boardsLabel.textContent = selected[0].dataset.name;
    else boardsLabel.textContent = `${selected.length} of ${boxes.length} job boards`;
  }

  // Search shortly after the last checkbox change, so ticking several boards runs one search.
  let selectionTimer = null;
  function onSelectionChange() {
    updateBoardsLabel();
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(startSearch, 500);
  }

  /** Per-board result counts live next to each checkbox instead of in their own row. */
  function renderBoardCounts(sources) {
    const byId = new Map(sources.map((s) => [s.id, s]));
    for (const badge of sourcesBox.querySelectorAll('.count')) {
      const s = byId.get(badge.dataset.board);
      badge.classList.toggle('error', Boolean(s && s.error));
      badge.textContent = !s ? '' : s.error ? 'unavailable' : String(s.count);
    }
  }

  function setBusy(busy) {
    form.setAttribute('aria-busy', String(busy));
    refreshButton.disabled = busy;
    loadMoreButton.disabled = busy;
  }

  async function load(page = 1) {
    if (!activeQuery) return;
    const seq = ++requestSeq; // ignore responses from superseded requests
    const params = new URLSearchParams({
      ...activeQuery,
      sort: form.elements.sort.value,
      maxAge: form.elements.maxAge.value,
      page: String(page),
    });
    const more = page > 1;
    statusEl.textContent = more ? 'Loading more…' : 'Searching…';
    setBusy(true);
    try {
      const res = await fetch(`/api/boards/search?${params}`);
      const body = await res.json().catch(() => ({}));
      if (seq !== requestSeq) return;
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);

      // A clamped page (nothing new was found) adds nothing, so nothing repeats.
      if (!more || body.page === page) view.render(body.jobs, { append: more });
      currentPage = body.page;
      renderBoardCounts(body.sources);
      loadMoreBox.hidden = !body.hasMore;
      if (body.total === 0) {
        statusEl.textContent = `No jobs posted in the ${maxAgeLabel()}. Try a longer window, broader keywords or more boards.`;
      } else {
        const shown = Math.min(body.page * body.pageSize, body.total);
        const text = `Showing ${shown} of ${body.total}${body.hasMore ? '+' : ''} jobs`;
        statusEl.replaceChildren(document.createTextNode(text));
        if (body.nearMaxCount > 0) {
          statusEl.append(
            document.createTextNode(' · '),
            el('span', { class: 'status-warn' }, [
              el('span', { class: 'warn-icon', 'aria-hidden': 'true', text: '!' }),
              document.createTextNode(`${body.nearMaxCount} near the age limit`),
            ])
          );
        }
      }
    } catch (err) {
      if (seq !== requestSeq) return;
      statusEl.textContent = `Search failed: ${err.message}`;
      console.error(err);
    } finally {
      if (seq === requestSeq) setBusy(false);
    }
  }

  function startSearch() {
    const sources = selectedSources();
    if (sources.length === 0) {
      statusEl.textContent = 'Select at least one job board.';
      return;
    }
    activeQuery = {
      q: form.elements.q.value.trim(),
      location: form.elements.location.value.trim(),
      sources: sources.join(','),
    };
    load(1);
  }

  /** Empty the server cache, then search again so every board is queried fresh. */
  async function refresh() {
    setBusy(true);
    statusEl.textContent = 'Refreshing…';
    try {
      const res = await fetch('/api/cache/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw await responseError(res);
      startSearch();
    } catch (err) {
      statusEl.textContent = `Refresh failed: ${err.message}`;
      setBusy(false);
      console.error(err);
    }
  }

  /** Error for a failed API response, using the server's message when it sends one. */
  async function responseError(res) {
    const body = await res.json().catch(() => ({}));
    return new Error(body.error || `HTTP ${res.status}`);
  }

  async function loadBoards() {
    const res = await fetch('/api/boards');
    if (!res.ok) throw await responseError(res);
    const { boards } = await res.json();
    sourcesBox.replaceChildren(
      ...boards.map((b) =>
        el('label', { class: 'check' }, [
          el('input', { type: 'checkbox', name: 'sources', value: b.id, checked: '', 'data-name': b.name }),
          el('span', { class: 'check-name', text: b.name }),
          el('span', { class: 'count', 'data-board': b.id }),
        ])
      )
    );
    updateBoardsLabel();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    startSearch();
  });
  sourcesBox.addEventListener('change', onSelectionChange);
  dropdown.querySelectorAll('[data-select]').forEach((button) =>
    button.addEventListener('click', () => {
      const all = button.dataset.select === 'all';
      checkboxes().forEach((c) => {
        c.checked = all;
      });
      onSelectionChange();
    })
  );
  // Close the dropdown on outside click or Escape.
  document.addEventListener('click', (event) => {
    if (dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dropdown.open) {
      dropdown.open = false;
      dropdown.querySelector('summary').focus();
    }
  });
  // Age and sort changes apply immediately.
  form.elements.maxAge.addEventListener('change', () => load(1));
  form.elements.sort.addEventListener('change', () => load(1));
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
      await loadResume();
      load(1);
    },
  });

  // Initial search on landing, once we know whether to show resume-match icons.
  Promise.all([loadBoards(), loadResume().then((has) => resumeUpload.setLabel(resumeButton, has))])
    .then(startSearch)
    .catch((err) => {
      // A network error means this app's own server is down; otherwise show the
      // server's message (e.g. the job search backend being unavailable).
      statusEl.textContent =
        err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load job boards: ${err.message}`;
      console.error(err);
    });
})();
