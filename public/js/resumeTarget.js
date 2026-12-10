'use strict';

// Resume tab: the Target job card's header and form. With no target the card
// is a compact "Add a target job" box (also before the first upload, whose
// request carries the title); with one, the header names the role and a
// Change control opens the same box to update or clear it via
// PUT /api/resume/target (no re-upload). js/roleFit.js draws the fit itself.

window.JobResumeTarget = (() => {
  /**
   * What the card shows for a resume (or null): whether the form is open, the button's text.
   * Before an upload there is no button: the upload request carries the title.
   */
  function view(r, editing) {
    const set = Boolean(r && r.target);
    return {
      set,
      formOpen: !set || editing,
      button: r ? (set ? 'Update fit' : 'Get fit') : null,
      label: set ? 'New target job' : 'Add a target job',
    };
  }

  /**
   * @param {{ card: HTMLElement, heading: HTMLElement, form: HTMLElement, label: HTMLElement, input: HTMLInputElement,
   *           update: HTMLButtonElement, change: HTMLButtonElement, fit: HTMLElement,
   *           onStatus: (text: string) => void, onSaved: (resume) => void }} opts
   */
  function create({ card, heading, form, label, input, update, change, fit, onStatus, onSaved }) {
    let editing = false;
    let current = null;
    if (window.TitleAutocomplete) window.TitleAutocomplete.attach(input);

    function show(r) {
      current = r;
      const v = view(r, editing);
      if (!v.set) editing = false;
      card.classList.toggle('is-empty', !v.set);
      form.hidden = !v.formOpen;
      label.textContent = v.label;
      update.hidden = !v.button;
      if (v.button) update.textContent = v.button;
      change.hidden = !v.set;
      change.textContent = editing ? 'Cancel' : 'Change';
      change.setAttribute('aria-expanded', String(editing));
      if (v.set) {
        if (!editing) input.value = r.target.title;
        window.JobRoleFit.render(fit, heading, r.target);
      } else {
        heading.textContent = 'Target job';
        fit.replaceChildren();
      }
    }

    function setEditing(on) {
      editing = on;
      show(current);
      if (on) {
        input.focus();
        input.select();
      } else {
        change.focus();
      }
    }

    /** Scores the saved resume against the box's title (empty clears it). */
    async function retarget() {
      const title = input.value.trim();
      if (!title && !(current && current.target)) return onStatus('Type a job title first, e.g. Backend Engineer.');
      update.disabled = true;
      onStatus('Updating the fit…');
      try {
        const res = await fetch('/api/resume/target', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetRole: title }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
        editing = false;
        onSaved(body);
        onStatus(body.target ? `Compared with “${body.target.title}”.` : 'Target job cleared.');
        if (body.target) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        onStatus(`Update failed: ${err.message}`);
      } finally {
        update.disabled = false;
      }
    }

    update.addEventListener('click', retarget);
    change.addEventListener('click', () => setEditing(!editing));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !update.hidden) retarget();
      if (event.key === 'Escape' && editing) setEditing(false);
    });
    return { show };
  }

  return { create, view };
})();
