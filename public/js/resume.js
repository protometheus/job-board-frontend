'use strict';

// Resume tab: upload a resume, show what the backend recognized in it, delete it.
// The file goes to the backend as base64 in JSON (state changes are JSON-only);
// the backend keeps only the interpretation, never the file or its text.

(() => {
  const { el, formatDate, matchIcon } = window.JobUI;

  const MAX_BYTES = 2 * 1024 * 1024;
  const form = document.getElementById('resume-form');
  const fileInput = document.getElementById('resume-file');
  const uploadButton = form.querySelector('button[type="submit"]');
  const statusEl = document.getElementById('resume-status');
  const profileEl = document.getElementById('resume-profile');
  const staleEl = document.getElementById('resume-stale');
  const summaryEl = document.getElementById('resume-summary');
  const skillsEl = document.getElementById('resume-skills');
  const deleteButton = document.getElementById('resume-delete');

  async function responseError(res) {
    const body = await res.json().catch(() => ({}));
    return new Error(body.error || `HTTP ${res.status}`);
  }

  function experienceText(r) {
    const years = r.yearsExperience > 0 ? `${r.yearsExperience}+ years` : '';
    return [r.seniority, years].filter(Boolean).join(' · ');
  }

  function render(r) {
    if (!r) {
      profileEl.hidden = true;
      return;
    }
    staleEl.hidden = !r.stale;
    summaryEl.replaceChildren();
    const rows = [
      ['File', r.filename],
      ['Uploaded', formatDate(r.uploadedAt)],
      ['Roles', r.roles.join(', ')],
      ['Experience', experienceText(r)],
    ];
    for (const [label, value] of rows.filter(([, v]) => v)) {
      summaryEl.append(el('dt', { text: label }), el('dd', { text: value }));
    }
    skillsEl.replaceChildren();
    for (const category of r.categories) {
      const skills = r.skills.filter((s) => s.category === category);
      if (!skills.length) continue;
      const chips = skills.map((s) =>
        el('li', { class: 'chip', title: `Mentioned ${s.mentions} time${s.mentions === 1 ? '' : 's'}`, text: s.name })
      );
      skillsEl.append(el('h3', { text: category }), el('ul', { class: 'chips' }, chips));
    }
    profileEl.hidden = false;
  }

  function renderLegend() {
    const bands = [
      [90, 'Strong match (80–100)'],
      [70, 'Good match (60–79)'],
      [50, 'Fair match (40–59)'],
      [20, 'Low match (0–39)'],
      [null, 'Not enough skills listed in the job to score'],
    ];
    document.getElementById('match-legend').replaceChildren(
      ...bands.map(([score, label]) => el('li', {}, [matchIcon(score, label), document.createTextNode(label)]))
    );
  }

  /** Base64 without building one huge argument list (String.fromCharCode has a cap). */
  function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  async function load() {
    const res = await fetch('/api/resume');
    if (res.status === 404) return render(null);
    if (!res.ok) throw await responseError(res);
    render(await res.json());
  }

  async function upload(event) {
    event.preventDefault();
    const file = fileInput.files[0];
    if (!file) return;
    if (file.size > MAX_BYTES) {
      statusEl.textContent = 'That file is larger than 2 MB.';
      return;
    }
    uploadButton.disabled = true;
    statusEl.textContent = 'Reading your resume…';
    try {
      const res = await fetch('/api/resume', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentBase64: toBase64(await file.arrayBuffer()) }),
      });
      if (!res.ok) throw await responseError(res);
      const r = await res.json();
      render(r);
      statusEl.textContent = `Found ${r.skills.length} skill${r.skills.length === 1 ? '' : 's'}. Job cards now show your match.`;
      form.reset();
    } catch (err) {
      statusEl.textContent = `Upload failed: ${err.message}`;
    } finally {
      uploadButton.disabled = false;
    }
  }

  async function remove() {
    if (!window.confirm('Delete the saved resume data? Job cards will stop showing match scores.')) return;
    deleteButton.disabled = true;
    try {
      const res = await fetch('/api/resume', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) throw await responseError(res);
      render(null);
      statusEl.textContent = 'Resume data deleted.';
    } catch (err) {
      statusEl.textContent = `Delete failed: ${err.message}`;
    } finally {
      deleteButton.disabled = false;
    }
  }

  form.addEventListener('submit', upload);
  deleteButton.addEventListener('click', remove);
  renderLegend();
  load().catch((err) => {
    statusEl.textContent =
      err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load your resume: ${err.message}`;
  });
})();
