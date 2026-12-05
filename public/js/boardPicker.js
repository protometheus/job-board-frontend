'use strict';

// Job Boards tab: the "job boards" dropdown checklist, with each board's
// result count beside its checkbox.

window.JobBoardPicker = (() => {
  const { el } = window.JobUI;

  /** Error for a failed API response, using the server's message when it sends one. */
  async function responseError(res) {
    const body = await res.json().catch(() => ({}));
    return new Error(body.error || `HTTP ${res.status}`);
  }

  /**
   * @param {{ dropdown: HTMLDetailsElement, box: HTMLElement, label: HTMLElement, onChange: () => void, onRetry?: () => void }} opts
   *   onChange runs shortly after the last checkbox change, so ticking several boards runs one search.
   *   onRetry runs from an unavailable board's "Retry" (a refresh: boards are cached together).
   */
  function create({ dropdown, box, label, onChange, onRetry = () => {} }) {
    const checkboxes = () => [...box.querySelectorAll('input[type="checkbox"]')];
    const all = () => checkboxes().map((c) => c.value);
    const selected = () => checkboxes().filter((c) => c.checked).map((c) => c.value);

    /** Dropdown button text: "All job boards (5)", "3 of 5 job boards", or the single board's name. */
    function updateLabel() {
      const boxes = checkboxes();
      const on = boxes.filter((c) => c.checked);
      if (on.length === boxes.length) label.textContent = `All job boards (${boxes.length})`;
      else if (on.length === 0) label.textContent = 'No job boards selected';
      else if (on.length === 1) label.textContent = on[0].dataset.name;
      else label.textContent = `${on.length} of ${boxes.length} job boards`;
    }

    /** Ticks only the given boards; unknown ids are ignored, and none known means all. */
    function select(ids) {
      const wanted = new Set(ids || []);
      const any = checkboxes().some((c) => wanted.has(c.value));
      checkboxes().forEach((c) => {
        c.checked = !any || wanted.has(c.value);
      });
      updateLabel();
    }

    let timer = null;
    function changed() {
      updateLabel();
      clearTimeout(timer);
      timer = setTimeout(onChange, 500);
    }

    /** Per-board result counts live next to each checkbox instead of in their own row. */
    function renderCounts(sources) {
      const byId = new Map(sources.map((s) => [s.id, s]));
      for (const badge of box.querySelectorAll('.count')) {
        const s = byId.get(badge.dataset.board);
        badge.classList.toggle('error', Boolean(s && s.error));
        badge.textContent = !s ? '' : s.error ? 'unavailable' : String(s.count);
        if (s && s.error) {
          const retry = el('button', { type: 'button', class: 'link-button retry', text: 'Retry', title: 'Refresh every board, retrying this one' });
          retry.addEventListener('click', (event) => {
            event.preventDefault(); // don't toggle the board's checkbox
            onRetry();
          });
          badge.append(' ', retry);
        }
      }
    }

    async function load() {
      const res = await fetch('/api/boards');
      if (!res.ok) throw await responseError(res);
      const { boards } = await res.json();
      box.replaceChildren(
        ...boards.map((b) =>
          el('label', { class: 'check' }, [
            el('input', { type: 'checkbox', name: 'sources', value: b.id, checked: '', 'data-name': b.name }),
            el('span', { class: 'check-name', text: b.name }),
            el('span', { class: 'count', 'data-board': b.id }),
          ])
        )
      );
      updateLabel();
    }

    box.addEventListener('change', changed);
    dropdown.querySelectorAll('[data-select]').forEach((button) =>
      button.addEventListener('click', () => {
        const on = button.dataset.select === 'all';
        checkboxes().forEach((c) => {
          c.checked = on;
        });
        changed();
      })
    );
    // Close the dropdown on outside click or Escape.
    document.addEventListener('click', (event) => {
      if (dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dropdown.open) {
        dropdown.open = false;
        dropdown.querySelector('summary').focus();
      }
    });

    return { load, all, selected, select, renderCounts };
  }

  return { create, responseError };
})();
