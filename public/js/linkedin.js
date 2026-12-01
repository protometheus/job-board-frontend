'use strict';

// LinkedIn tab: every search runs a live scrape with the user's own LinkedIn session.

(() => {
  const { isHttpsUrl, formatDate, createResultsView } = window.JobUI;

  const form = document.getElementById('search-form');
  const statusEl = document.getElementById('status');
  const view = createResultsView({
    list: document.getElementById('job-list'),
    detail: document.getElementById('job-detail'),
    metaOf: (job) => [job.company, job.location, job.workplaceType].filter(Boolean).join(' · '),
    detailRows: (job) => [
      ['Company', job.company],
      ['Location', job.location],
      ['Workplace', job.workplaceType],
      ['Posted', job.postedAt],
      ['Search', job.searchKeywords],
      ['Scraped', formatDate(job.scrapedAt)],
    ],
    linkOf: (job) =>
      isHttpsUrl(job.url, { host: 'www.linkedin.com' }) ? { href: job.url, label: 'View on LinkedIn' } : null,
  });

  // Array.prototype.sort is stable, so 'newest' keeps LinkedIn's relevance order within one scrape.
  const SORTERS = {
    newest: (a, b) => b.scrapedAt.localeCompare(a.scrapedAt),
    title: (a, b) => a.title.localeCompare(b.title),
    company: (a, b) => a.company.localeCompare(b.company),
  };

  let currentJobs = [];

  function renderSorted() {
    view.render([...currentJobs].sort(SORTERS[form.elements.sort.value] || SORTERS.newest));
  }

  function show(jobs, emptyMessage, label) {
    currentJobs = jobs;
    renderSorted();
    statusEl.textContent =
      jobs.length === 0 ? emptyMessage : `${jobs.length} job${jobs.length === 1 ? '' : 's'} ${label}`;
  }

  function setBusy(busy) {
    for (const control of form.elements) control.disabled = busy;
    form.setAttribute('aria-busy', String(busy));
  }

  async function loadSavedJobs() {
    statusEl.textContent = 'Loading saved jobs…';
    try {
      const res = await fetch('/api/jobs');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { jobs } = await res.json();
      show(jobs, 'No saved jobs yet. Enter keywords above to search LinkedIn.', 'saved (most recent first)');
    } catch (err) {
      statusEl.textContent = 'Could not load jobs. Is the server running?';
      console.error(err);
    }
  }

  async function searchLinkedIn(keywords, location) {
    setBusy(true);
    statusEl.textContent =
      'Searching LinkedIn… this usually takes 20–60 seconds. If a Chrome window opens, sign in there.';
    try {
      const res = await fetch('/api/searches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords, location }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      show(body.jobs, 'LinkedIn returned no jobs for this search.', 'from LinkedIn');
    } catch (err) {
      statusEl.textContent = `Search failed: ${err.message}`;
      console.error(err);
    } finally {
      setBusy(false);
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const keywords = form.elements.q.value.trim();
    if (!keywords) {
      statusEl.textContent = 'Enter keywords to search LinkedIn.';
      form.elements.q.focus();
      return;
    }
    searchLinkedIn(keywords, form.elements.location.value.trim());
  });

  // Re-sort locally; never re-scrape just to change order.
  form.elements.sort.addEventListener('change', renderSorted);

  loadSavedJobs();
})();
