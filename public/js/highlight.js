'use strict';

// Marks resume skills in a job description: the ones you have in green, the
// ones the job wants that you lack in amber. The backend decides which skills
// match (job.match); this only finds those names in the text to show them.
// Built with text nodes and <mark> elements, never HTML.

window.JobHighlight = (() => {
  const { el } = window.JobUI;

  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** A whole-word pattern; short names ("Go", "R") must match their case to skip everyday words. */
  function patternFor(name) {
    return new RegExp(`(?<![\\p{L}\\d+#])${escape(name)}(?![\\p{L}\\d+#])`, name.length <= 3 ? 'gu' : 'giu');
  }

  /**
   * Splits text into [{ text, kind }] runs, kind 'have' | 'gap' | null.
   * Longer names win where matches overlap ("Java" inside "JavaScript" never shows).
   */
  function segments(text, have = [], gap = []) {
    const names = [...have.map((n) => [n, 'have']), ...gap.map((n) => [n, 'gap'])]
      .filter(([n]) => n)
      .sort(([a], [b]) => b.length - a.length);
    const taken = [];
    for (const [name, kind] of names) {
      for (const m of text.matchAll(patternFor(name))) {
        const start = m.index;
        const end = start + m[0].length;
        if (!taken.some((t) => start < t.end && end > t.start)) taken.push({ start, end, kind });
      }
    }
    taken.sort((a, b) => a.start - b.start);
    const out = [];
    let at = 0;
    for (const t of taken) {
      if (t.start > at) out.push({ text: text.slice(at, t.start), kind: null });
      out.push({ text: text.slice(t.start, t.end), kind: t.kind });
      at = t.end;
    }
    if (at < text.length) out.push({ text: text.slice(at), kind: null });
    return out;
  }

  /** The description element with skills marked, or null when nothing is marked. */
  function render(text, match) {
    if (!match || !text) return null;
    const runs = segments(text, match.matched, match.missing);
    if (!runs.some((r) => r.kind)) return null;
    const body = el('div', { class: 'description' }, runs.map((r) =>
      r.kind ? el('mark', { class: `skill-${r.kind}`, text: r.text }) : document.createTextNode(r.text)
    ));
    const key = el('p', { class: 'highlight-key muted' }, [
      el('mark', { class: 'skill-have', text: 'Skills you have' }),
      document.createTextNode(' · '),
      el('mark', { class: 'skill-gap', text: 'Skills to add' }),
    ]);
    return el('div', {}, [key, body]);
  }

  return { segments, render };
})();
