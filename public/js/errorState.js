'use strict';

// Error states: a message with a Retry button, shared by every page that fetches.

window.JobErrorState = (() => {
  /** A "Retry" button that runs onRetry; it sits inline after an error message. */
  function retryButton(onRetry) {
    const button = window.JobUI.el('button', { type: 'button', class: 'link-button retry', text: 'Retry' });
    button.addEventListener('click', onRetry);
    return button;
  }

  /** Replaces a container's content with the message and its Retry button. */
  function show(container, message, onRetry) {
    container.replaceChildren(message, ' ', retryButton(onRetry));
  }

  return { retryButton, show };
})();
