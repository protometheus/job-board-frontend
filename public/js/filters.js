'use strict';

// Job Boards tab: the "More filters" menu (fully remote, salary listed, level,
// companies to hide) and the chips that show which filters are on. The
// backend applies them (remote, salary, level, exclude query parameters).

window.JobFilters = (() => {
  const { el } = window.JobUI;

  const LEVELS = { junior: 'Junior', mid: 'Mid', senior: 'Senior', staff: 'Staff+' };
  const MAX_COMPANIES = 20;
  const MAX_COMPANY_CHARS = 80;
  const NONE = { remote: 'any', salary: 'any', level: '', exclude: '' };

  /** Company names from a comma-separated box, trimmed, deduplicated and capped like the backend. */
  function companies(text) {
    const seen = new Set();
    return String(text || '').split(',')
      .map((c) => c.trim().slice(0, MAX_COMPANY_CHARS))
      .filter((c) => c && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()))
      .slice(0, MAX_COMPANIES);
  }

  /** Query parameters for the filters that are on. */
  function params(s) {
    const p = {};
    if (s.remote === 'full') p.remote = 'full';
    if (s.salary === 'listed') p.salary = 'listed';
    const levels = s.level.split(',').filter((l) => l in LEVELS);
    if (levels.length) p.level = levels.join(',');
    const names = companies(s.exclude);
    if (names.length) p.exclude = names.join(',');
    return p;
  }

  /** [label, the state without that filter] for each filter that is on. */
  function active(s) {
    const out = [];
    if (s.remote === 'full') out.push(['Fully remote', { ...s, remote: 'any' }]);
    if (s.salary === 'listed') out.push(['Salary listed', { ...s, salary: 'any' }]);
    const levels = s.level.split(',').filter((l) => l in LEVELS);
    for (const l of levels) out.push([`${LEVELS[l]} level`, { ...s, level: levels.filter((x) => x !== l).join(',') }]);
    const names = companies(s.exclude);
    for (const c of names) out.push([`Not ${c}`, { ...s, exclude: names.filter((x) => x !== c).join(', ') }]);
    return out;
  }

  /**
   * @param {{ form: HTMLFormElement, label: HTMLElement, chips: HTMLElement, onChange: () => void }} opts
   */
  function create({ form, label, chips, onChange }) {
    const levelBoxes = () => [...form.querySelectorAll('input[name="level"]')];

    function state() {
      return {
        remote: form.elements.remote.checked ? 'full' : 'any',
        salary: form.elements.salary.checked ? 'listed' : 'any',
        level: levelBoxes().filter((c) => c.checked).map((c) => c.value).join(','),
        exclude: companies(form.elements.exclude.value).join(', '),
      };
    }

    function apply(s) {
      form.elements.remote.checked = s.remote === 'full';
      form.elements.salary.checked = s.salary === 'listed';
      const levels = s.level.split(',');
      levelBoxes().forEach((c) => {
        c.checked = levels.includes(c.value);
      });
      form.elements.exclude.value = s.exclude;
      render();
    }

    function render() {
      const on = active(state());
      label.textContent = on.length ? `Filters (${on.length})` : 'More filters';
      chips.replaceChildren(...on.map(([text, without]) => {
        const remove = el('button', { type: 'button', class: 'chip-remove', 'aria-label': `Remove filter: ${text}`, text: '×' });
        remove.addEventListener('click', () => {
          apply(without);
          onChange();
        });
        return el('li', { class: 'chip chip-filter' }, [document.createTextNode(text), remove]);
      }));
      if (on.length > 1) {
        const all = el('button', { type: 'button', class: 'link-button', text: 'Clear all' });
        all.addEventListener('click', () => {
          clear();
          onChange();
        });
        chips.append(el('li', {}, [all]));
      }
      chips.hidden = on.length === 0;
    }

    const clear = () => apply(NONE);
    const count = () => active(state()).length;

    for (const name of ['remote', 'salary']) form.elements[name].addEventListener('change', () => { render(); onChange(); });
    levelBoxes().forEach((c) => c.addEventListener('change', () => { render(); onChange(); }));
    form.elements.exclude.addEventListener('change', () => { render(); onChange(); });
    const clearButton = form.querySelector('#filters-clear');
    if (clearButton) clearButton.addEventListener('click', () => { clear(); onChange(); });

    return { state, apply, params: () => params(state()), clear, count };
  }

  return { create, params, active, companies, LEVELS };
})();
