'use strict';

// Resume tab: correct the skills the resume was read with. Each skill chip
// has a × to remove it, and "Add a skill" offers the backend's catalog
// (GET /api/skills). Changes go to PUT /api/resume/skills, which also re-runs
// the ATS keywords check and score and the target fit; job match rings use
// the corrected list. The result shows next to the form, where the user is.

window.JobSkillEditor = (() => {
  const { el } = window.JobUI;

  async function send(body) {
    const res = await fetch('/api/resume/skills', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    return out;
  }

  /** Catalog names not already on the resume, for the add box's suggestions. */
  function suggestions(catalog, skills) {
    const have = new Set(skills.map((s) => s.name.toLowerCase()));
    return catalog.filter((s) => !have.has(s.name.toLowerCase())).map((s) => s.name);
  }

  /** "Added Go. ATS score 68 → 72/100." — the score part only when there is one to compare. */
  function doneText(action, before, r) {
    const after = r && r.ats && r.ats.checks && r.ats.checks.length ? r.ats.score : null;
    if (before == null || after == null) return `${action}. Job matches use the updated skills.`;
    const ats = before === after ? `ATS report re-checked: still ${after}/100.` : `ATS report re-checked: ${before} → ${after}/100.`;
    return `${action}. ${ats} Job matches use the updated skills.`;
  }

  /**
   * @param {{ form: HTMLFormElement, datalist: HTMLDataListElement, onSaved: (resume) => void }} opts
   *   The form holds a .skill-status element for results; onSaved redraws the page with the new resume.
   */
  function create({ form, datalist, onSaved }) {
    let catalog = [];
    let skills = [];
    let atsScore = null;
    const statusEl = form.querySelector('.skill-status');
    const submit = form.querySelector('button[type="submit"]');
    const say = (text) => { statusEl.textContent = text; };

    /** Sends an edit; resolves to whether it was saved (on failure the caller re-enables its control). */
    async function apply(body, action) {
      const before = atsScore;
      say('Updating your skills…');
      try {
        const r = await send(body);
        onSaved(r);
        say(doneText(action, before, r));
        return true;
      } catch (err) {
        say(`Could not update skills: ${err.message}`);
        return false;
      }
    }

    /** A skill chip with its remove button. */
    function chip(skill) {
      const remove = el('button', { type: 'button', class: 'chip-remove', 'aria-label': `Remove ${skill.name}`, text: '×' });
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        const saved = await apply({ remove: [skill.name] }, `Removed ${skill.name}`);
        if (!saved) remove.disabled = false;
      });
      const weak = skill.strength === 'weak';
      const tip = `Mentioned ${skill.mentions} time${skill.mentions === 1 ? '' : 's'}${weak ? '. Only mentioned as familiar with: counts less in matches' : ''}`;
      return el('li', { class: weak ? 'chip chip-weak' : 'chip', title: tip }, [document.createTextNode(skill.name), remove]);
    }

    /** The resume's current skills and ATS score (null without a report), after each render. */
    function setSkills(list, score = null) {
      skills = list;
      atsScore = score;
      datalist.replaceChildren(...suggestions(catalog, skills).map((name) => el('option', { value: name })));
    }

    async function loadCatalog() {
      try {
        const res = await fetch('/api/skills');
        if (res.ok) catalog = (await res.json()).skills;
      } catch {
        // No suggestions; adding still works for known names.
      }
      setSkills(skills, atsScore);
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = form.elements.skill;
      const name = input.value.trim();
      if (!name) return say('Type a skill to add, e.g. Kubernetes.');
      const known = catalog.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (catalog.length && !known) return say(`“${name}” isn't a skill we know. Pick one from the suggestions.`);
      const canonical = known ? known.name : name;
      if (skills.some((s) => s.name.toLowerCase() === canonical.toLowerCase())) return say(`${canonical} is already listed.`);
      submit.disabled = true;
      // Clear the box only once it's saved, so a failed add can be retried as typed.
      if (await apply({ add: [canonical] }, `Added ${canonical}`)) input.value = '';
      submit.disabled = false;
    });

    loadCatalog();
    return { chip, setSkills, clearStatus: () => say('') };
  }

  return { create, suggestions, doneText };
})();
