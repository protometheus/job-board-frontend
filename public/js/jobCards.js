'use strict';

// Job Boards tab: what each job card and its detail panel show (meta lines,
// age and repost notices, match ring, tracking badges and buttons, marked
// skills, Apply / View links, and "Tailor resume to this job").

window.JobCards = (() => {
  const { el, isHttpsUrl } = window.JobUI;
  const { matchOf, detailRows: matchRows } = window.JobMatch;
  const { relativeDays, relativeDate, fullDate, salary } = window.JobFormat;

  function ageText(job) {
    if (job.ageDays === null || job.ageDays === undefined) return '';
    if (job.ageDays < 1) return 'today';
    // Round so 4.7 days reads "5d ago": it should look as close to the limit as it is.
    return `${Math.round(job.ageDays)}d ago`;
  }

  /** "2 days ago": from the posting date, else the server's age. */
  function postedText(job) {
    return relativeDate(job.postedAt) || relativeDays(job.ageDays);
  }

  /** Sets the job's title as the Resume tab's target job, then opens that tab's fit card. */
  async function tailor(job, button, onStatus) {
    button.disabled = true;
    onStatus(`Comparing your resume with “${job.title}”…`);
    try {
      const res = await fetch('/api/resume/target', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRole: job.title.slice(0, 100) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      window.location.assign('/resume#target-card');
    } catch (err) {
      onStatus(`Could not compare: ${err.message}`);
      button.disabled = false;
    }
  }

  /**
   * @param {{ list: HTMLElement, detail: HTMLElement, tracker: object, tracking: object,
   *           maxAgeLabel: () => string, hasResume: () => boolean, onTracked: (job) => void,
   *           onStatus: (text: string) => void }} opts
   */
  function create({ list, detail, tracker, tracking, maxAgeLabel, hasResume, onTracked, onStatus }) {
    /** Secondary "Tailor resume" (with a resume), then the Save / Applied / Hide toggles. */
    function actionsOf(job) {
      const actions = [];
      if (hasResume()) {
        const button = el('button', { type: 'button', class: 'secondary', text: 'Tailor resume to this job',
          title: 'See how your resume fits this job title, and what to change, on the Resume tab' });
        button.addEventListener('click', () => tailor(job, button, onStatus));
        actions.push(button);
      }
      actions.push(tracking.toggleGroup(job, onTracked));
      return actions;
    }

    return window.JobResultsView.create({
      list,
      detail,
      metaOf: (job) => [job.company, job.location].filter(Boolean).join(' · '),
      // Everything is remote-friendly, so only call out Hybrid. Salary stands out; the source is quietest.
      subMetaOf: (job) => [
        { text: job.workplaceType === 'Hybrid' ? 'Hybrid' : '' },
        { text: salary(job.salary), kind: 'salary' },
        { text: postedText(job), title: fullDate(job.postedAt) },
        { text: job.sourceName, kind: 'source' },
      ],
      warningOf: (job) =>
        job.nearMaxAge ? `Posted ${ageText(job)}, near your "${maxAgeLabel()}" limit. It may already be filled or closed.` : null,
      // Blue "↻" for jobs posted on more than one occasion (reposts are counted server-side).
      noticeOf: (job) => {
        if (!(job.repostCount > 0)) return null;
        const last = new Date(job.lastRepostedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        return `Reposted ${job.repostCount} time${job.repostCount === 1 ? '' : 's'} · last reposted ${last}`;
      },
      // The facts line repeats the card's meta in one place; the match rows are only here.
      factsOf: (job) => [
        job.company, job.location, job.workplaceType, salary(job.salary),
        postedText(job) && `Posted ${postedText(job)}`, job.sourceName && `via ${job.sourceName}`,
      ],
      factsTitleOf: (job) => (fullDate(job.postedAt) ? `Posted ${fullDate(job.postedAt)}` : ''),
      avatarOf: (job) => window.JobAvatar.create(job.company),
      detailRows: matchRows,
      // Tracked jobs are stored without a match score; show no ring rather than "not enough skills".
      matchOf: (job) => ('match' in job ? matchOf(job) : null),
      badgesOf: tracking.badgesOf,
      cardClassOf: tracking.cardClassOf,
      actionsOf,
      descriptionOf: (job) => window.JobHighlight.render(job.description, job.match),
      onOpen: (job) => tracker.markOpened(job),
      // Boards require a direct link back to the original posting, crediting them by name.
      applyOf: (job) => (isHttpsUrl(job.applyUrl) ? { href: job.applyUrl, label: 'Apply' } : null),
      linkOf: (job) => (isHttpsUrl(job.url) ? { href: job.url, label: `View on ${job.sourceName}` } : null),
    });
  }

  return { create, ageText };
})();
