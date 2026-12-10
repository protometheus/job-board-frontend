'use strict';

// Resume tab: the ATS-style report (what an applicant tracking system would
// see when it parses the resume). The backend builds the report; this module
// only renders it. Contact values and the parsed text arrive once, in the
// upload response, and are never stored, so later visits show only whether
// each field was found.

(() => {
  const { el, matchIcon, statusLabel } = window.JobUI;

  const STATUS_ORDER = { fail: 0, warn: 1, pass: 2 };
  const STATUS_LABEL = { fail: 'Fail', warn: 'Warning', pass: 'Pass' };

  /** Checks with failures first, then warnings, then passes (stable within each). */
  function sortChecks(checks) {
    return checks
      .map((c, i) => [c, i])
      .sort(([a, i], [b, j]) => (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3) || i - j)
      .map(([c]) => c);
  }

  function counts(checks) {
    const n = { pass: 0, warn: 0, fail: 0 };
    for (const c of checks) if (c.status in n) n[c.status] += 1;
    return n;
  }

  function countsText(n) {
    const part = (k, one, many) => `${n[k]} ${n[k] === 1 ? one : many}`;
    return [part('pass', 'passed', 'passed'), part('warn', 'warning', 'warnings'), part('fail', 'failed', 'failed')].join(' · ');
  }

  /** What a contact row shows: the value from this upload, else found / not found. */
  function contactText(field) {
    if (field.value) return field.value;
    return field.found ? 'Found' : 'Not found';
  }

  function scoreHeader(ats) {
    const tip = `ATS readability ${ats.score} out of 100`;
    return el('div', { class: 'ats-score' }, [
      matchIcon(ats.score, tip),
      el('span', { class: 'ats-score-value', text: `${ats.score}/100` }),
      el('span', { class: 'muted', text: countsText(counts(ats.checks)) }),
    ]);
  }

  function checkItems(checks) {
    return el('ul', { class: 'ats-checks' }, checks.map((c) =>
      el('li', { class: `ats-check ats-${c.status}` }, [
        statusLabel(c.status, STATUS_LABEL[c.status] || c.status),
        el('div', {}, [el('strong', { text: c.title }), el('p', { text: c.detail })]),
      ])
    ));
  }

  /** Failures and warnings first, in full; passing checks collapse into "N checks passed". */
  function checkList(checks) {
    const sorted = sortChecks(checks);
    const passed = sorted.filter((c) => c.status === 'pass');
    const open = sorted.filter((c) => c.status !== 'pass');
    const out = [open.length ? checkItems(open) : el('p', { class: 'muted', text: 'No failures or warnings.' })];
    if (passed.length) {
      out.push(el('details', { class: 'ats-passed print-open' }, [
        el('summary', { text: `${passed.length} check${passed.length === 1 ? '' : 's'} passed` }),
        checkItems(passed),
      ]));
    }
    return out;
  }

  function sectionChips(sections) {
    return el('ul', { class: 'chips' }, sections.map((s) =>
      el('li', { class: `chip ${s.found ? '' : 'chip-missing'}`.trim(), text: `${s.found ? '✓' : '✗'} ${s.name}` })
    ));
  }

  function statsList(stats) {
    const rows = [
      ['Words', stats.words],
      ['Lines', stats.lines],
      ['Bullet points', stats.bullets],
      ['Date ranges', stats.dateRanges],
      ['Lines with numbers', stats.quantified],
    ];
    if (stats.pages) rows.push(['Pages', stats.pages]);
    return el('dl', {}, rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: String(v) })]));
  }

  /** Fills the report card: score, checks, headings found and counts. */
  function renderReport(container, ats) {
    container.replaceChildren(
      scoreHeader(ats),
      ...checkList(ats.checks),
      el('h3', { text: 'Section headings found' }),
      sectionChips(ats.sections),
      el('h3', { text: 'Counts' }),
      statsList(ats.stats),
    );
  }

  /** Fills the "What an ATS sees" card: contact fields and the parsed text. */
  function renderView(container, ats, parsedText) {
    const contact = el('dl', {}, ats.contact.flatMap((f) => [
      el('dt', { text: f.label }),
      el('dd', { class: f.found ? '' : 'ats-missing', text: contactText(f) }),
    ]));
    const children = [el('h3', { text: 'Contact details' }), contact];
    if (parsedText == null) {
      children.push(el('h3', { text: 'Parsed text' }), el('p', {
        class: 'muted',
        text: 'The text is shown only right after an upload; it is never saved. Upload the resume again to see it.',
      }));
    } else {
      children.push(parsedTextDetails(parsedText));
    }
    container.replaceChildren(...children);
  }

  /** The full parsed text, its hint and Copy, collapsed by default (opened for print). */
  function parsedTextDetails(parsedText) {
    const copy = el('button', { type: 'button', class: 'secondary copy-button', text: 'Copy text' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(parsedText);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Copy failed: select the text instead';
      }
    });
    return el('details', { class: 'ats-text-details print-open' }, [
      el('summary', { text: 'Parsed text' }),
      el('p', { class: 'muted', text: 'The plain text an ATS extracts, in the order it reads it. Anything missing here is invisible to it.' }),
      copy,
      el('pre', { class: 'ats-text', tabindex: '0', text: parsedText }),
    ]);
  }

  window.JobATS = { sortChecks, counts, countsText, contactText, renderReport, renderView };
})();
