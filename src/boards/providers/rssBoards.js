'use strict';

/**
 * Job boards published as RSS feeds of their latest jobs (filtered locally).
 *
 * Most of these feeds have no structured location, so US eligibility comes
 * from the title or from an explicit phrase in the description
 * (inferUsLocation). Jobs with no explicit US statement are excluded later by
 * the US-only filter, never guessed. All links go to the original posting.
 */

const { cleanText } = require('../normalize');
const { inferUsLocation } = require('../usOnly');
const { rssBoard, splitRoleAtCompany, parenthetical, workplaceFrom } = require('./helpers');

/** Location from the title's parentheses if it's a place, else from the description. */
function locationFrom(titleText, html) {
  const paren = parenthetical(titleText).replace(/\b(remote|hybrid|on-?site)\b[,\s]*/gi, '').trim();
  return paren || inferUsLocation(cleanText(html, 4000));
}

const weworkremotely = rssBoard({
  id: 'weworkremotely',
  name: 'We Work Remotely',
  homepage: 'https://weworkremotely.com',
  url: 'https://weworkremotely.com/remote-jobs.rss',
  extraFields: ['region', 'skills'],
  map: (item) => {
    // Titles look like "Company: Job Title".
    const sep = (item.title || '').indexOf(': ');
    return {
      id: item.guid || item.link,
      title: sep > 0 ? item.title.slice(sep + 2) : item.title,
      company: sep > 0 ? item.title.slice(0, sep) : '',
      location: item.region,
      workplaceType: 'Remote',
      postedAt: item.pubDate,
      tags: [item.category, ...(item.skills || '').split(/,\s*|\s+and\s+/)].filter(Boolean),
      url: item.link,
      description: item.html,
    };
  },
});

const jobspresso = rssBoard({
  id: 'jobspresso',
  name: 'Jobspresso',
  homepage: 'https://jobspresso.co',
  url: 'https://jobspresso.co/feed/?post_type=job_listing',
  // dc:creator holds "Company<br>⚲ Location".
  map: (item) => {
    const [company, place = ''] = String(item['dc:creator'] || '').split(/<br\s*\/?>/i);
    return {
      id: item.guid || item.link,
      title: item.title,
      company,
      location: cleanText(place).replace(/^⚲\s*/, ''),
      workplaceType: 'Remote',
      postedAt: item.pubDate,
      url: item.link,
      description: item.html,
    };
  },
});

/** Boards whose titles read "Role at Company" and whose jobs are all remote. */
function roleAtCompanyBoard({ id, name, homepage, url }) {
  return rssBoard({
    id,
    name,
    homepage,
    url,
    map: (item) => {
      const { role, company } = splitRoleAtCompany(item.title);
      return {
        id: item.guid || item.link,
        title: role,
        company: company || cleanText(item['dc:creator'], 120),
        location: locationFrom(role, item.html),
        workplaceType: 'Remote',
        postedAt: item.pubDate,
        url: item.link,
        description: item.html,
      };
    },
  });
}

const realworkfromanywhere = roleAtCompanyBoard({
  id: 'realworkfromanywhere',
  name: 'Real Work From Anywhere',
  homepage: 'https://www.realworkfromanywhere.com',
  url: 'https://www.realworkfromanywhere.com/rss.xml',
});

const remotefirstjobs = roleAtCompanyBoard({
  id: 'remotefirstjobs',
  name: 'Remote First Jobs',
  homepage: 'https://remotefirstjobs.com',
  url: 'https://remotefirstjobs.com/rss/jobs.rss',
});

const nodesk = roleAtCompanyBoard({
  id: 'nodesk',
  name: 'NoDesk',
  homepage: 'https://nodesk.co',
  url: 'https://nodesk.co/remote-jobs/index.xml',
});

const remotewoman = rssBoard({
  id: 'remotewoman',
  name: 'Remote Woman',
  homepage: 'https://remotewoman.com',
  url: 'https://remotewoman.com/feed/?post_type=job_listing',
  // dc:creator is the poster's username, not the company, so company is left blank.
  map: (item) => ({
    id: item.guid || item.link,
    title: item.title,
    company: '',
    location: locationFrom(item.title, item.html),
    workplaceType: 'Remote',
    postedAt: item.pubDate,
    url: item.link,
    description: item.html,
  }),
});

const larajobs = rssBoard({
  id: 'larajobs',
  name: 'LaraJobs',
  homepage: 'https://larajobs.com',
  url: 'https://larajobs.com/feed',
  extraFields: ['job:location', 'job:company', 'job:salary', 'job:tags'],
  map: (item) => ({
    id: item.guid || item.link,
    title: item.title,
    company: item['job:company'],
    location: item['job:location'],
    workplaceType: workplaceFrom(item['job:location'], item.title),
    postedAt: item.pubDate,
    salary: item['job:salary'],
    tags: ['Laravel', ...String(item['job:tags'] || '').split(',')].filter(Boolean),
    url: item.link,
    description: item.html,
  }),
});

const cryptocurrencyjobs = rssBoard({
  id: 'cryptocurrencyjobs',
  name: 'Cryptocurrency Jobs',
  homepage: 'https://cryptocurrencyjobs.co',
  url: 'https://cryptocurrencyjobs.co/index.xml',
  map: (item) => {
    const { role, company } = splitRoleAtCompany(item.title);
    return {
      id: item.guid || item.link,
      title: role,
      company,
      location: locationFrom(role, item.html),
      workplaceType: workplaceFrom(parenthetical(role), cleanText(item.html, 600)),
      postedAt: item.pubDate,
      tags: ['Crypto'],
      url: item.link,
      description: item.html,
    };
  },
});

const dribbble = rssBoard({
  id: 'dribbble',
  name: 'Dribbble Jobs',
  homepage: 'https://dribbble.com/jobs',
  url: 'https://dribbble.com/jobs.rss',
  // Titles read "Company is hiring for a position of Role in Location".
  map: (item) => {
    const t = cleanText(item.title, 300);
    const m = t.match(/^(.*?) is hiring for a position of (.*) in (.*)$/i);
    const company = m ? m[1] : cleanText(item['dc:creator'], 120);
    const role = m ? m[2] : t;
    const place = m ? m[3] : '';
    const isRemote = /^remote\b/i.test(place);
    return {
      id: item.guid || item.link,
      title: role,
      company,
      location: isRemote ? inferUsLocation(cleanText(item.html, 4000)) || place : place,
      workplaceType: isRemote ? 'Remote' : workplaceFrom(cleanText(item.html, 600)),
      postedAt: item.pubDate,
      tags: ['Design'],
      url: item.link,
      description: item.html,
    };
  },
});

module.exports = {
  weworkremotely,
  jobspresso,
  realworkfromanywhere,
  remotefirstjobs,
  nodesk,
  remotewoman,
  larajobs,
  cryptocurrencyjobs,
  dribbble,
};
