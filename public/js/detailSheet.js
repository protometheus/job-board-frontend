'use strict';

// On narrow screens (below the 860px two-column breakpoint) the job detail panel
// is a full-screen sheet: body.sheet-open shows it and locks the page behind it
// (see styles.css). Close / Back and Escape close it and return focus to the card
// that opened it. On wide screens the class has no effect: the panel stays a side panel.

window.JobDetailSheet = (() => {
  const NARROW = '(max-width: 859.98px)';

  /** @param {HTMLElement} detail the panel; its Close button has class "detail-close". */
  function create(detail) {
    let opener = null;
    const body = () => document.body;
    const narrow = () => window.matchMedia(NARROW).matches;
    /** True while the sheet covers the page (narrow screen, a job open). */
    const isOpen = () => !detail.hidden && body().classList.contains('sheet-open') && narrow();

    /** Called after the panel shows a job; card is the job's card in the list. */
    function show(card) {
      opener = card || opener;
      body().classList.add('sheet-open');
      if (!narrow()) return;
      const close = detail.querySelector('.detail-close');
      if (close) close.focus();
    }

    /** Closes the sheet and returns focus to the card that opened it. */
    function close() {
      const wasOpen = isOpen();
      body().classList.remove('sheet-open');
      if (!wasOpen || !opener) return;
      opener.focus();
      opener.scrollIntoView({ block: 'nearest' });
    }

    /** The list was replaced: nothing is open any more. */
    function reset() {
      body().classList.remove('sheet-open');
      opener = null;
    }

    return { show, close, reset, isOpen };
  }

  return { create, NARROW };
})();
