'use strict';

// Packaged build only: for each HTML page in a directory, concatenates the /js/*.js scripts
// (in their load order) into one content-hashed file and rewrites the script tags.
// Dev serves the individual files. No minifier: no new dependency, and gzip does most of the work.
//
//   node scripts/bundle.js [publicDir]

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCRIPT_RE = /[ \t]*<script src="\/js\/([A-Za-z0-9_.-]+\.js)"><\/script>\n?/g;

function bundlePage(dir, htmlFile) {
  const html = fs.readFileSync(path.join(dir, htmlFile), 'utf8');
  const names = [...html.matchAll(SCRIPT_RE)].map((m) => m[1]);
  if (!names.length) return null;
  const code = names.map((n) => fs.readFileSync(path.join(dir, 'js', n), 'utf8').trimEnd()).join(';\n') + '\n';
  const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 10);
  const bundle = `bundle.${hash}.js`;
  fs.writeFileSync(path.join(dir, 'js', bundle), code);
  let first = true;
  const out = html.replace(SCRIPT_RE, () => {
    if (!first) return '';
    first = false;
    return `  <script src="/js/${bundle}"></script>\n`;
  });
  fs.writeFileSync(path.join(dir, htmlFile), out);
  return bundle;
}

function bundleDir(dir) {
  const bundles = {};
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.html'))) {
    const b = bundlePage(dir, f);
    if (b) bundles[f] = b;
  }
  return bundles;
}

if (require.main === module) {
  console.log(bundleDir(path.resolve(process.argv[2] || path.join(__dirname, '..', 'public'))));
}

module.exports = { bundleDir };
