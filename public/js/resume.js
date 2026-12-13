'use strict';

// Resume tab: upload a resume (js/resumeUpload.js), show the keywords the
// backend recognized, the fit for an optional target job (js/resumeTarget.js,
// js/roleFit.js) and its ATS report (js/atsReport.js), replace or delete it.

(() => {
  const { el, formatDate } = window.JobUI;
  const resumeUpload = window.JobResumeUpload;
  const ats = window.JobATS;

  const $ = (id) => document.getElementById(id);
  const uploadButton = $('resume-upload');
  const replaceButton = $('resume-replace');
  const statusEl = $('resume-status');
  const profileEl = $('resume-profile');
  const staleEl = $('resume-stale');
  const skillsEl = $('resume-skills');
  const deleteButton = $('resume-delete');
  const nav = $('report-nav');
  const say = (text) => {
    statusEl.textContent = text;
  };
  const editor = window.JobSkillEditor.create({
    form: $('skill-add'), datalist: $('skill-catalog'),
    onSaved: (r) => render(r),
  });
  const target = window.JobResumeTarget.create({
    card: $('target-card'), heading: $('target-heading'), form: $('target-form'), label: $('target-label'),
    input: $('target-role'), update: $('target-update'), change: $('target-change'), fit: $('target-fit'),
    onStatus: say, onSaved: (r) => render(r),
  });
  // The target job becomes the Job Boards search default for this session (JobUI.targetJob).
  // With a resume loaded it follows what the backend accepted (render); before an upload,
  // what's typed is the target the upload will send, so it's saved as entered.
  let loaded = false;
  $('target-role').addEventListener('change', (e) => {
    if (!loaded) window.JobUI.targetJob.set(e.target.value);
  });
  // The parsed text and contact values come only with an upload and are never saved. Keep this
  // visit's copy in memory so a later skill edit or target change doesn't blank "What an ATS sees".
  let lastView = null;
  const atsCards = [$('ats-report-card'), $('ats-view-card')];

  async function responseError(res) {
    const body = await res.json().catch(() => ({}));
    return new Error(body.error || `HTTP ${res.status}`);
  }

  /** One line of facts: "Backend / Frontend · Senior · 7+ years". */
  function factsText(r) {
    const years = r.yearsExperience > 0 ? `${r.yearsExperience}+ years` : '';
    return [r.roles.join(' / '), r.seniority, years].filter(Boolean).join(' · ');
  }

  /** Before an upload the drop zone leads; after it, a one-line bar with Replace and Delete. */
  function renderHeader(r) {
    $('drop-zone').hidden = Boolean(r);
    $('resume-bar').hidden = !r;
    staleEl.hidden = !(r && r.stale);
    if (r) $('resume-file').textContent = [r.filename, formatDate(r.uploadedAt)].filter(Boolean).join(' · ');
  }

  function render(r) {
    loaded = Boolean(r);
    if (r) window.JobUI.targetJob.set(r.target ? r.target.title : '');
    renderHeader(r);
    window.JobResumeNav.render(nav, r);
    renderATS(r);
    target.show(r);
    if (!r) {
      profileEl.hidden = true;
      return;
    }
    const facts = factsText(r);
    $('resume-facts').textContent = facts;
    $('resume-facts').hidden = !facts;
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
    ats.renderReport($('ats-report'), report);
    ats.renderView($('ats-view'), view.report, view.parsedText);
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
      window.JobUI.targetJob.set(''); // a deleted resume's target no longer drives the search
      render(null);
      uploadButton.focus(); // the bar with Delete is gone; the drop zone's Upload takes focus
      say('Resume data deleted.');
    } catch (err) {
      say(`Delete failed: ${err.message}`);
    } finally {
      deleteButton.disabled = false;
    }
  }

  resumeUpload.attach({
    button: uploadButton,
    moreButtons: [replaceButton],
    input: $('resume-upload-file'),
    dropZone: $('resume-page'), // drop anywhere on the page, before or after the first upload
    targetInput: $('target-role'),
    onStatus: say,
    onUploaded: (r) => {
      editor.clearStatus(); // results of edits to the previous resume no longer apply
      render(r);
      statusEl.textContent += ' Job cards now show your match.';
    },
  });
  deleteButton.addEventListener('click', remove);
  window.JobResumeNav.attachPrint();
  window.JobUI.renderMatchLegend($('match-legend'));
  window.JobDropdowns.attach(); // the "?" popovers close on an outside click or Escape
  const loadingEl = $('resume-loading');
  function start() {
    loadingEl.hidden = false;
    statusEl.textContent = '';
    load()
      .then(() => {
        // Cards are hidden until the resume loads, so a link like /resume#target-card scrolls only now.
        const card = location.hash && $(location.hash.slice(1));
        if (card && !card.hidden) card.scrollIntoView({ block: 'start' });
      })
      .catch((err) => {
        window.JobErrorState.show(
          statusEl,
          err instanceof TypeError ? 'Could not reach the app server. Is it running?' : `Could not load your resume: ${err.message}.`,
          start,
        );
      })
      .finally(() => { loadingEl.hidden = true; });
  }
  start();
})();
