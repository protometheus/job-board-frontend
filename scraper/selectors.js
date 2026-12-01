'use strict';

/**
 * Everything that depends on LinkedIn's markup and URLs lives here. LinkedIn
 * changes its pages often; when the scraper stops finding jobs, this is the
 * only file to update.
 *
 * Current layout (Nov 2026, /jobs/search-results/): class names are hashed and
 * change between deploys, so we rely on stable attributes and element order:
 *   <div role="button" componentkey="job-card-component-ref-<jobId>">
 *     <p><span>(screen-reader title)</span><span aria-hidden="true">Title</span></p>
 *     <p>Company</p>
 *     <p>City, ST (Remote)</p>
 *     <p>…salary / benefits / "Posted 2 weeks ago" / "Easy Apply"…</p>
 */
const SELECTORS = {
  search: {
    path: '/jobs/search-results/',
    card: 'div[role="button"][componentkey^="job-card-component-ref-"]',
    cardIdAttr: 'componentkey',
    cardIdPrefix: 'job-card-component-ref-',
    visibleTitle: 'span[aria-hidden="true"]',
  },
};

/**
 * Build a search URL. The new search page ignores the `location` parameter,
 * so the location is folded into the query text ("engineer in Austin, TX").
 */
function buildSearchUrl({ keywords, location, start }) {
  const url = new URL(`https://www.linkedin.com${SELECTORS.search.path}`);
  url.searchParams.set('keywords', location ? `${keywords} in ${location}` : keywords);
  if (start) url.searchParams.set('start', String(start));
  return url.toString();
}

/**
 * Runs inside the browser page (via page.$$eval), so it must be self-contained.
 * @param {Element[]} cards
 * @param {typeof SELECTORS.search} sel
 */
function extractJobCards(cards, sel) {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const workplaceRe = /\s*\((On-site|Remote|Hybrid)\)\s*$/i;

  return cards
    .map((card) => {
      const id = (card.getAttribute(sel.cardIdAttr) || '').slice(sel.cardIdPrefix.length);
      const paragraphs = [...card.querySelectorAll('p')];
      const [titleP, companyP, locationP, ...rest] = paragraphs;

      const visible = titleP && titleP.querySelector(sel.visibleTitle);
      const title = clean((visible || titleP || {}).textContent);
      const rawLocation = clean(locationP && locationP.textContent);
      const workplace = rawLocation.match(workplaceRe);

      // "Posted 2 weeks ago2 weeks ago" (screen-reader + visible copies) → "2 weeks ago"
      const postedText = rest.map((p) => clean(p.textContent)).find((t) => /posted/i.test(t)) || '';
      const posted = postedText.match(/posted\s+(.*?\bago|today|yesterday|just now)/i);

      return {
        id,
        title,
        company: clean(companyP && companyP.textContent),
        location: rawLocation.replace(workplaceRe, ''),
        workplaceType: workplace ? workplace[1] : '',
        postedAt: posted ? posted[1] : '',
      };
    })
    .filter((job) => /^\d+$/.test(job.id) && job.title);
}

module.exports = { SELECTORS, buildSearchUrl, extractJobCards };
