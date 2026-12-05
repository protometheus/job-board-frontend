'use strict';

// Resume tab: correct the skills the resume was read with. Each skill chip
// has a × to remove it, and "Add a skill" offers the backend's catalog
// (GET /api/skills). Changes go to PUT /api/resume/skills, which also
// rescores the target fit; job match rings use the corrected list.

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

  /**
   * @param {{ form: HTMLFormElement, datalist: HTMLDataListElement, onSaved: (resume) => void, onStatus: (text: string) => void }} opts
   */
  function create({ form, datalist, onSaved, onStatus }) {
    let catalog = [];
    let skills = [];

    /** Sends an edit; resolves to whether it was saved (on failure the caller re-enables its button). */
    async function apply(body, done) {
      try {
        const r = await send(body);
        onSaved(r);
        onStatus(done);
        return true;
      } catch (err) {
        onStatus(`Could not update skills: ${err.message}`);
        return false;
      }
    }

    /** A skill chip with its remove button. */
    function chip(skill) {
      const remove = el('button', { type: 'button', class: 'chip-remove', 'aria-label': `Remove ${skill.name}`, text: '×' });
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        const saved = await apply({ remove: [skill.name] }, `Removed ${skill.name}. Job matches use the updated skills.`);
        if (!saved) remove.disabled = false;
      });
      const tip = `Mentioned ${skill.mentions} time${skill.mentions === 1 ? '' : 's'}`;
      return el('li', { class: 'chip', title: tip }, [document.createTextNode(skill.name), remove]);
    }

    function setSkills(list) {
      skills = list;
      datalist.replaceChildren(...suggestions(catalog, skills).map((name) => el('option', { value: name })));
    }

    async function loadCatalog() {
      try {
        const res = await fetch('/api/skills');
        if (res.ok) catalog = (await res.json()).skills;
      } catch {
        // No suggestions; adding still works for known names.
      }
      setSkills(skills);
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = form.elements.skill;
      const name = input.value.trim();
      if (!name) return;
      const known = catalog.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (catalog.length && !known) {
        onStatus(`“${name}” isn't a skill we know. Pick one from the suggestions.`);
        return;
      }
      input.value = '';
      apply({ add: [known ? known.name : name] }, `Added ${known ? known.name : name}. Job matches use the updated skills.`);
    });

    loadCatalog();
    return { chip, setSkills };
  }

  return { create, suggestions };
})();
