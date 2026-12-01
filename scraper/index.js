'use strict';

/**
 * LinkedIn job scraper (CLI). The web app runs the same scrape on every
 * search; this CLI is for scripted or manual refreshes.
 *
 * Usage:
 *   npm run scrape -- --keywords "backend engineer" --location "Remote" --limit 50
 *   npm run scrape:headful      # keep the Chrome window visible the whole time
 */

const { config } = require('../src/config');
const { createJobStore } = require('../src/jobStore');
const { scrapeJobs } = require('./scrape');

function parseArgs(argv) {
  const args = {
    keywords: config.search.keywords,
    location: config.search.location,
    limit: config.search.maxResults,
    headful: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--headful') args.headful = true;
    else if (flag === '--keywords') args.keywords = argv[++i] || args.keywords;
    else if (flag === '--location') args.location = argv[++i] || args.location;
    else if (flag === '--limit') {
      const n = Number.parseInt(argv[++i], 10);
      if (!Number.isNaN(n)) args.limit = n;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const jobs = await scrapeJobs(args);
  const result = createJobStore(config.dataFile).upsertMany(jobs);
  console.log(
    `Done. Scraped ${jobs.length}; added ${result.added}, updated ${result.updated}, total stored ${result.total}.`
  );
}

main().catch((err) => {
  // Print only the message — never dump objects that could contain session data.
  console.error(`Scrape failed: ${err.message}`);
  process.exit(1);
});
