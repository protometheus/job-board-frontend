'use strict';

// Resume tab: upload a resume (js/resumeUpload.js), show the keywords the
// backend recognized, the fit for an optional target job (js/roleFit.js)
// and its ATS report (js/atsReport.js), delete it.

(() => {
  const { el, formatDate } = window.JobUI;
  const resumeUpload = window.JobResumeUpload;
  const ats = window.JobATS;

  const uploadButton = document.getElementById('resume-upload');
  const statusEl = document.getElementById('resume-status');
  const profileEl = document.getElementById('resume-profile');
  const staleEl = document.getElementById('resume-stale');
  const summaryEl = document.getElementById('resume-summary');
  const skillsEl = document.getElementById('resume-skills');
  const deleteButton = document.getElementById('resume-delete');
  const targetCard = document.getElementById('target-card');
  const targetInput = document.getElementById('target-role');
  const targetButton = document.getElementById('target-update');
  const nav = document.getElementById('report-nav');
  const editor = window.JobSkillEditor.create({
    form: document.getElementById('skill-add'), datalist: document.getElementById('skill-catalog'),
    onSaved: (r) => render(r),
  });
  // The parsed text and contact values come only with an upload and are never saved. Keep this
  // visit's copy in memory so a later skill edit or target change doesn't blank "What an ATS sees".
  let lastView = null;
  const atsCards = [document.getElementById('ats-report-card'), document.getElementById('ats-view-card')];

  async function responseError(res) {
    const body = await res.json().catch(() => ({}));
    return new Error(body.error || `HTTP ${res.status}`);
  }

  function experienceText(r) {
    const years = r.yearsExperience > 0 ? `${r.yearsExperience}+ years` : '';
    return [r.seniority, years].filter(Boolean).join(' · ');
  }

  function render(r) {
    resumeUpload.setLabel(uploadButton, Boolean(r));
    window.JobResumeNav.render(nav, r);
    // The target can change without a re-upload once a resume is saved.
    targetButton.hidden = !r;
    if (r && r.target && !targetInput.value) targetInput.value = r.target.title;
    renderATS(r);
    targetCard.hidden = !(r && r.target);
    if (r && r.target) {
      window.JobRoleFit.render(document.getElementById('target-fit'), document.getElementById('target-heading'), r.target);
    }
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
      const chips = skills.map(editor.chip);
      skillsEl.append(el('h3', { text: category }), el('ul', { class: 'chips' }, chips));
    }
    editor.setSkills(r.skills, r.ats && r.ats.checks.length ? r.ats.score : null);
    profileEl.hidden = false;
  }

  /** The ATS cards; hidden when there is no report (no resume, or read by older rules). */
  function renderATS(r) {
    const report = r && r.ats && r.ats.checks.length ? r.ats : null;
    for (const card of atsCards) card.hidden = !report;
    if (!report) return;
    const view = withLastView(report, r.parsedText);
    ats.renderReport(document.getElementById('ats-report'), report);
    ats.renderView(document.getElementById('ats-view'), view.report, view.parsedText);
  }

  /** This upload's text and contact values, reused for responses that don't carry them. */
  function withLastView(report, parsedText) {
    if (parsedText != null) {
      lastView = { parsedText, contact: new Map(report.contact.map((f) => [f.label, f.value])) };
      return { report, parsedText };
    }
    if (!lastView) return { report, parsedText: null };
    const contact = report.contact.map((f) => ({ ...f, value: f.value || lastView.contact.get(f.label) || '' }));
    return { report: { ...report, contact }, parsedText: lastView.parsedText };
  }

  async function load() {
    const res = await fetch('/api/resume');
    if (res.status === 404) return render(null);
    if (!res.ok) throw await responseError(res);
    render(await res.json());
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
      lastView = null;
      editor.clearStatus();
      render(null);
      statusEl.textContent = 'Resume data deleted.';
    } catch (err) {
      statusEl.textContent = `Delete failed: ${err.message}`;
    } finally {
      deleteButton.disabled = false;
    }
  }

  /** Scores the saved resume against the target box's title (empty clears it); no re-upload. */
  async function retarget() {
    targetButton.disabled = true;
    statusEl.textContent = 'Updating the fit…';
    try {
      const res = await fetch('/api/resume/target', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole: targetInput.value.trim() }),
      });
      if (!res.ok) throw await responseError(res);
      const r = await res.json();
      render(r);
      statusEl.textContent = r.target ? `Compared with “${r.target.title}”.` : 'Target job cleared.';
      if (r.target) targetCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      statusEl.textContent = `Update failed: ${err.message}`;
    } finally {
      targetButton.disabled = false;
    }
  }

  resumeUpload.attach({
    button: uploadButton,
    input: document.getElementById('resume-upload-file'),
    dropZone: document.getElementById('drop-zone'),
    targetInput: document.getElementById('target-role'),
    onStatus: (text) => {
      statusEl.textContent = text;
    },
    onUploaded: (r) => {
      editor.clearStatus(); // results of edits to the previous resume no longer apply
      render(r);
      statusEl.textContent += ' Job cards now show your match.';
    },
  });
  deleteButton.addEventListener('click', remove);
  targetButton.addEventListener('click', retarget);
  targetInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !targetButton.hidden) retarget();
  });
  window.JobUI.renderMatchLegend(document.getElementById('match-legend'));
  window.JobDropdowns.attach(); // the "?" match legend closes on an outside click or Escape
  load()
    .then(() => {
      // Cards are hidden until the resume loads, so a link like /resume#target-card scrolls only now.
      const target = location.hash && document.getElementById(location.hash.slice(1));
      if (target && !target.hidden) target.scrollIntoView({ block: 'start' });
    })
    .catch((err) => {
      statusEl.textContent =
        err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load your resume: ${err.message}`;
    });
})();
