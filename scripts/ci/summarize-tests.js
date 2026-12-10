'use strict';

/**
 * Turns `node --test` spec-reporter output into a short Markdown summary for
 * the GitHub Actions job summary and the PR comment.
 *
 * Usage: node scripts/ci/summarize-tests.js <test-output.txt> <exit-code> <label>
 */

const fs = require('fs');

const [file, exitCodeArg = '1', label = 'Tests'] = process.argv.slice(2);
const output = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
// Strip ANSI colour codes in case the reporter emitted them.
const text = output.replace(/\x1b\[[0-9;]*m/g, '');

// npm run test:verbose (CI) uses the spec reporter ("ℹ tests 55"); TAP ("# tests 55") is parsed
// too, so a reporter change can't silently produce an empty summary.
function stat(name) {
  const m = text.match(new RegExp(`^(?:ℹ|#) ${name} (\\d+(?:\\.\\d+)?)`, 'm'));
  return m ? Number(m[1]) : null;
}

const total = stat('tests');
const passed = stat('pass');
const failed = stat('fail');
const skipped = stat('skipped');
const durationMs = stat('duration_ms');
// Zero tests counts as a failure: it usually means the test glob matched nothing.
const ok = exitCodeArg === '0' && failed === 0 && total > 0;

// Failing test names: spec lists them after "failing tests:", TAP as "not ok N - name".
const failingSection = text.split(/^✖ failing tests:\s*$/m)[1] || '';
const failures = [
  ...[...failingSection.matchAll(/^\s*✖ (.+?)(?: \([\d.]+m?s\))?$/gm)].map((m) => m[1]),
  ...[...text.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]),
]
  .map((name) => name.trim())
  .filter((name, i, all) => all.indexOf(name) === i)
  .slice(0, 20);

const icon = ok ? '✅' : '❌';
const lines = [];
lines.push(`### ${icon} ${label}: ${ok ? 'all tests passed' : 'tests failed'}`);
lines.push('');
if (total === null) {
  lines.push('The test runner produced no summary (it may have crashed before running tests). See the job log.');
} else if (total === 0) {
  lines.push('No tests were run. Check the test file pattern in `package.json`.');
} else {
  lines.push('| Total | Passed | Failed | Skipped | Duration |');
  lines.push('| ----: | -----: | -----: | ------: | -------: |');
  lines.push(`| ${total} | ${passed ?? 0} | ${failed ?? 0} | ${skipped ?? 0} | ${durationMs !== null ? `${(durationMs / 1000).toFixed(1)} s` : 'n/a'} |`);
}
if (failures.length) {
  lines.push('');
  lines.push('<details open><summary>Failing tests</summary>');
  lines.push('');
  for (const name of failures) lines.push(`- \`${name.replace(/`/g, "'")}\``);
  lines.push('');
  lines.push('</details>');
}

process.stdout.write(`${lines.join('\n')}\n`);
