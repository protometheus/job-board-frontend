'use strict';

// "Copy link to this search": the search is already in the page URL (searchState.js).

window.JobCopyLink = (() => {
  const RESET_MS = 2000;

  /**
   * @param {HTMLElement} button  its text is its label, swapped for a confirmation after a click
   * @param {{ url?: () => string, clipboard?: { writeText: (s: string) => Promise<void> }, setTimer?: Function }} opts
   */
  function attach(button, { url = () => window.location.href, clipboard = navigator.clipboard, setTimer = setTimeout } = {}) {
    const label = button.textContent;
    let timer = null;
    const say = (text) => {
      button.textContent = text;
      timer = setTimer(() => { button.textContent = label; }, RESET_MS);
    };
    button.addEventListener('click', async () => {
      if (timer !== null) clearTimeout(timer);
      try {
        await clipboard.writeText(url());
        say('Link copied');
      } catch {
        say('Could not copy');
      }
    });
  }

  return { attach };
})();
