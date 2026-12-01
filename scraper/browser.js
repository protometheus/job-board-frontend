'use strict';

/**
 * Launches the user's installed Google Chrome with a dedicated profile and
 * attaches Playwright to it over the DevTools protocol.
 *
 * Why not Playwright's bundled browser? Google ("Continue with Google") blocks
 * sign-in from automation-launched browsers. A normally launched Chrome that we
 * attach to afterwards lets the user sign in any way LinkedIn supports.
 *
 * Why a dedicated profile? Chrome refuses remote debugging on the user's
 * default profile (a protection against cookie theft), and isolating the
 * scraper's session keeps it separate from everyday browsing.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');

const CHROME_PATHS = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'],
  win32: [
    `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
  ],
};

function findChrome(override) {
  const candidates = override ? [override] : CHROME_PATHS[process.platform] || [];
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) {
    throw new Error('Google Chrome not found. Install it, or set CHROME_PATH in .env.');
  }
  return found;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForDevTools(port, child, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        'Chrome exited immediately. Is a previous scraper Chrome window still open? Close it and retry.'
      );
    }
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for Chrome to start.');
}

/**
 * @returns {Promise<{ page: import('playwright-core').Page, close: () => Promise<void> }>}
 */
async function launchChrome({ chromePath, profileDir, headless }) {
  fs.mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  const port = await getFreePort();

  const args = [
    `--user-data-dir=${profileDir}`,
    // DevTools listens on localhost only, and only while the scrape runs.
    `--remote-debugging-port=${port}`,
    '--no-first-run',
    '--no-default-browser-check',
  ];
  if (headless) args.push('--headless');
  args.push('about:blank');

  const child = spawn(chromePath, args, { stdio: 'ignore' });
  await waitForDevTools(port, child);

  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0] || (await context.newPage());

  async function close() {
    try {
      // Graceful shutdown so Chrome flushes cookies to the profile on disk.
      const cdp = await browser.newBrowserCDPSession();
      await cdp.send('Browser.close');
    } catch {
      // already closed
    }
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const timer = setTimeout(() => {
        child.kill();
        resolve();
      }, 5_000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  return { page, close };
}

module.exports = { findChrome, launchChrome };
