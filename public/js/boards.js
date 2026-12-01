'use strict';

// Job Boards tab: searches public job board APIs (US-only, remote-friendly).
// The server memoizes each search; sorting and paging just re-read that result.

(() => {
  const { el, isHttpsUrl, formatDate, createResultsView } = window.JobUI;

  const form = document.getElementById('search-form');
  const sourcesBox = document.getElementById('sources');
  const statusEl = document.getElementById('status');
  const sourceStatus = document.getElementById('source-status');
  const pagers = [...document.querySelectorAll('.pager')];
  function ageText(job) {
    if (job.ageDays === null || job.ageDays === undefined) return '';
    if (job.ageDays < 1) return 'today';
    const days = Math.floor(job.ageDays);
    return `${days} day${days === 1 ? '' : 's'} ago`;
  }

  function maxAgeLabel() {
    const select = form.elements.maxAge;
    return select.options[select.selectedIndex].text;
  }

  const view = createResultsView({
    list: document.getElementById('job-list'),
    detail: document.getElementById('job-detail'),
    metaOf: (job) =>
      [job.company, job.location, job.workplaceType, job.salary, ageText(job), `via ${job.sourceName}`]
        .filter(Boolean)
        .join(' · '),
    warningOf: (job) =>
      job.nearMaxAge ? `Posted ${ageText(job)}, close to your ${maxAgeLabel()} limit. It may be filled or closed.` : null,
    detailRows: (job) => [
      ['Company', job.company],
      ['Location', job.location],
      ['Workplace', job.workplaceType],
      ['Salary', job.salary],
      ['Posted', [formatDate(job.postedAt), ageText(job) && `(${ageText(job)})`].filter(Boolean).join(' ')],
      ['Tags', (job.tags || []).join(', ')],
      ['Source', job.sourceName],
    ],
    // Boards require a direct link back to the original posting, crediting them by name.
    linkOf: (job) => (isHttpsUrl(job.url) ? { href: job.url, label: `View on ${job.sourceName}` } : null),
  });

  // The query is fixed when "Search" is pressed; sort and page changes reuse it.
  let activeQuery = null;
  let requestSeq = 0;

  function selectedSources() {
    return [...sourcesBox.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value);
  }

  function renderSourceStatus(sources) {
    sourceStatus.replaceChildren(
      ...sources.map((s) => {
        const detail = s.error ? s.error : `${s.count}${s.cached ? ' (cached)' : ''}`;
        return el('li', { class: s.error ? 'source-error' : '' }, [
          el('a', { href: s.homepage, target: '_blank', rel: 'noopener', text: s.name }),
          document.createTextNode(`: ${detail}`),
        ]);
      })
    );
  }

  function renderPagers({ page, pages, total }) {
    for (const pager of pagers) {
      pager.hidden = total === 0;
      pager.querySelector('[data-page="prev"]').disabled = page <= 1;
      pager.querySelector('[data-page="next"]').disabled = page >= pages;
      pager.querySelector('.page-info').textContent = `Page ${page} of ${pages}`;
    }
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
    statusEl.textContent = 'Searching job boards…';
    form.setAttribute('aria-busy', 'true');
    try {
      const res = await fetch(`/api/boards/search?${params}`);
      const body = await res.json().catch(() => ({}));
      if (seq !== requestSeq) return;
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);

      view.render(body.jobs);
      renderSourceStatus(body.sources);
      renderPagers(body);
      const first = (body.page - 1) * body.pageSize + 1;
      const when = body.cached ? ` · cached from ${new Date(body.searchedAt).toLocaleTimeString()}` : '';
      statusEl.textContent =
        body.total === 0
          ? `No US remote-friendly jobs posted within ${maxAgeLabel().toLowerCase()}. Try a longer window, broader keywords or more boards.`
          : `Showing ${first}–${first + body.jobs.length - 1} of ${body.total} US remote-friendly jobs${when}`;
      if (page !== 1) window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (seq !== requestSeq) return;
      statusEl.textContent = `Search failed: ${err.message}`;
      console.error(err);
    } finally {
      if (seq === requestSeq) form.setAttribute('aria-busy', 'false');
    }
  }

  let currentPage = 1;
  function goTo(page) {
    currentPage = page;
    load(page);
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
    goTo(1);
  }

  async function loadBoards() {
    const res = await fetch('/api/boards');
    const { boards } = await res.json();
    sourcesBox.replaceChildren(
      ...boards.map((b) =>
        el('label', { class: 'check' }, [
          el('input', { type: 'checkbox', name: 'sources', value: b.id, checked: '' }),
          document.createTextNode(` ${b.name}`),
        ])
      )
    );
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    startSearch();
  });
  // Sort and age changes re-read the cached search; they never re-query the boards.
  form.elements.sort.addEventListener('change', () => goTo(1));
  form.elements.maxAge.addEventListener('change', () => goTo(1));
  for (const pager of pagers) {
    pager.querySelector('[data-page="prev"]').addEventListener('click', () => goTo(currentPage - 1));
    pager.querySelector('[data-page="next"]').addEventListener('click', () => goTo(currentPage + 1));
  }

  // Initial search on landing.
  loadBoards()
    .then(startSearch)
    .catch((err) => {
      statusEl.textContent = 'Could not load job boards. Is the server running?';
      console.error(err);
    });
})();
