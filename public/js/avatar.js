'use strict';

// A round company-initial avatar for job cards (never a board or company logo).

window.JobAvatar = (() => {
  const HUES = 8;

  const initialOf = (company) => {
    const match = String(company || '').match(/[\p{L}\p{N}]/u);
    return match ? match[0].toUpperCase() : '';
  };

  /** Same company, same color class (avatar-0 … avatar-7); styled in CSS. */
  function hueOf(company) {
    let sum = 0;
    for (const ch of String(company)) sum = (sum * 31 + ch.codePointAt(0)) % 997;
    return sum % HUES;
  }

  /** The avatar span, or null without a company name. Decorative, so hidden from screen readers. */
  function create(company) {
    const initial = initialOf(company);
    if (!initial) return null;
    return window.JobUI.el('span', { class: `avatar avatar-${hueOf(company)}`, 'aria-hidden': 'true', text: initial });
  }

  return { create, initialOf, hueOf };
})();
