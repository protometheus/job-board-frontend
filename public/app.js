'use strict';

// All rendering uses createElement/textContent — never innerHTML — because
// job data is scraped from a third party and must be treated as untrusted.

const form = document.getElementById('search-form');
const list = document.getElementById('job-list');
const detail = document.getElementById('job-detail');
const statusEl = document.getElementById('status');

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

function isSafeLinkedInUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'www.linkedin.com';
  } catch {
    return false;
  }
}

function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

function renderDetail(job) {
  detail.replaceChildren();
  const rows = [
    ['Company', job.company],
    ['Location', job.location],
    ['Workplace', job.workplaceType],
    ['Posted', job.postedAt],
    ['Search', job.searchKeywords],
    ['Scraped', formatDate(job.scrapedAt)],
  ].filter(([, value]) => value);

  const dl = el('dl');
  for (const [label, value] of rows) {
    dl.append(el('dt', { text: label }), el('dd', { text: value }));
  }

  detail.append(el('h2', { text: job.title }), dl);

  if (isSafeLinkedInUrl(job.url)) {
    detail.append(
      el('a', {
        class: 'button-link',
        href: job.url,
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'View on LinkedIn',
      })
    );
  }
  detail.hidden = false;
}

function renderList(jobs) {
  list.replaceChildren();
  for (const job of jobs) {
    const meta = [job.company, job.location, job.workplaceType].filter(Boolean).join(' · ');
    const button = el('button', { type: 'button', class: 'job-card', 'aria-pressed': 'false' }, [
      el('div', { class: 'job-title', text: job.title }),
      el('div', { class: 'job-meta', text: meta }),
    ]);
    button.addEventListener('click', () => {
      list.querySelectorAll('[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      button.setAttribute('aria-pressed', 'true');
      renderDetail(job);
    });
    list.append(el('li', {}, [button]));
  }
}

async function loadJobs() {
  const params = new URLSearchParams(new FormData(form));
  statusEl.textContent = 'Loading jobs…';
  try {
    const res = await fetch(`/api/jobs?${params}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { count, jobs } = await res.json();
    renderList(jobs);
    detail.hidden = true;
    statusEl.textContent =
      count === 0
        ? 'No jobs found. Run `npm run scrape` (or `npm run seed` for sample data) and reload.'
        : `${count} job${count === 1 ? '' : 's'}`;
  } catch (err) {
    statusEl.textContent = 'Could not load jobs. Is the server running?';
    console.error(err);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  loadJobs();
});
form.querySelector('select[name="sort"]').addEventListener('change', loadJobs);

loadJobs();
