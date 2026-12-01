'use strict';

/**
 * All LinkedIn DOM selectors live here. LinkedIn changes its markup often;
 * when the scraper stops finding jobs, this is the only file to update.
 */
const SELECTORS = {
  login: {
    username: '#username',
    password: '#password',
    submit: 'button[type="submit"]',
  },
  search: {
    resultsPane: '.jobs-search-results-list, .scaffold-layout__list > div',
    card: 'li[data-occludable-job-id]',
    title: '.job-card-list__title, .job-card-container__link strong, a.job-card-container__link',
    company: '.artdeco-entity-lockup__subtitle, .job-card-container__primary-description',
    location: '.artdeco-entity-lockup__caption li, .job-card-container__metadata-item',
    posted: 'time',
  },
};

/**
 * Runs inside the browser page (via page.$$eval), so it must be self-contained.
 * @param {Element[]} cards
 * @param {typeof SELECTORS.search} sel
 */
function extractJobCards(cards, sel) {
  const text = (root, selector) => {
    const node = root.querySelector(selector);
    return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
  };
  return cards
    .map((card) => {
      const location = text(card, sel.location);
      const match = location.match(/\((On-site|Remote|Hybrid)\)/i);
      return {
        id: card.getAttribute('data-occludable-job-id') || '',
        title: text(card, sel.title),
        company: text(card, sel.company),
        location: location.replace(/\s*\((On-site|Remote|Hybrid)\)/i, ''),
        workplaceType: match ? match[1] : '',
        postedAt: text(card, sel.posted),
      };
    })
    .filter((job) => job.id && job.title);
}

module.exports = { SELECTORS, extractJobCards };
