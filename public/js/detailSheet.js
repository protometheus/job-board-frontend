'use strict';

// On narrow screens (below the 860px two-column breakpoint) the job detail panel
// is a full-screen sheet: body.sheet-open shows it and locks the page behind it
// (see styles.css), and everything outside the panel is made inert so Tab stays in
// the sheet. Close / Back and Escape close it and return focus to the card that
// opened it. The sheet opens only when a job is opened while narrow: narrowing the
// window keeps the job selected without popping the sheet, and widening it ends sheet
// mode. On wide screens the panel stays a side panel.

window.JobDetailSheet = (() => {
  const NARROW = '(max-width: 859.98px)';

  /** @param {HTMLElement} detail the panel; its Close button has class "detail-close". */
  function create(detail) {
    let opener = null;
    let inerted = [];
    const body = () => document.body;
    const media = window.matchMedia(NARROW);
    const narrow = () => window.matchMedia(NARROW).matches;
    /** True while the sheet covers the page (narrow screen, a job open). */
    const isOpen = () => !detail.hidden && body().classList.contains('sheet-open') && narrow();

    /** Makes every element outside the panel inert (on), or restores them (off). */
    function setInert(on) {
      if (!on) {
        inerted.forEach((node) => { node.inert = false; });
        inerted = [];
        return;
      }
      for (let node = detail; node && node.parentElement; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling === node || sibling.inert) continue;
          sibling.inert = true;
          inerted.push(sibling);
        }
      }
    }

    function leaveSheet() {
      body().classList.remove('sheet-open');
      setInert(false);
    }

    /** Called after the panel shows a job; card is the job's card in the list. */
    function show(card) {
      opener = card || opener;
      if (!narrow()) return;
      body().classList.add('sheet-open');
      setInert(true);
      const close = detail.querySelector('.detail-close');
      if (close) close.focus();
    }

    /** Closes the sheet and returns focus to the card that opened it. */
    function close() {
      const wasOpen = isOpen();
      leaveSheet();
      if (!wasOpen || !opener) return;
      opener.focus();
      opener.scrollIntoView({ block: 'nearest' });
    }

    /** The list was replaced: nothing is open any more. */
    function reset() {
      leaveSheet();
      opener = null;
    }

    /** Widening ends sheet mode; narrowing hides the side panel, so focus in it moves to its card. */
    function onBreakpoint(event) {
      if (!event.matches) {
        leaveSheet();
        return;
      }
      const active = document.activeElement;
      if (opener && active && detail.contains(active)) opener.focus();
    }
    if (media && media.addEventListener) media.addEventListener('change', onBreakpoint);

    return { show, close, reset, isOpen };
  }

  return { create, NARROW };
})();
