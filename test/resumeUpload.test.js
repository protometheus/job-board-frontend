'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/** Loads resumeUpload.js with a recording fetch; respond(req) returns { status, body }. */
function load(respond) {
  const requests = [];
  const sandbox = {
    btoa,
    fetch: async (url, init) => {
      const req = { url, ...init };
      requests.push(req);
      const { status, body } = respond(req);
      return { ok: status < 400, status, json: async () => body };
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/resumeUpload.js'), 'utf8'), sandbox);
  return { api: sandbox.window.JobResumeUpload, requests };
}

/** A File-like object. */
const file = (name, text, size = Buffer.byteLength(text)) => ({
  name, size, arrayBuffer: async () => new TextEncoder().encode(text).buffer,
});

/** Fake button and hidden file input with listeners. */
function controls() {
  const listeners = {};
  const button = {
    disabled: false, textContent: 'Upload resume',
    addEventListener: (e, f) => { listeners[`button:${e}`] = f; },
  };
  const input = {
    files: [], value: 'C:\\fakepath\\cv.txt', attrs: {}, clicks: 0,
    setAttribute(k, v) { this.attrs[k] = v; },
    click() { this.clicks += 1; },
    addEventListener: (e, f) => { listeners[`input:${e}`] = f; },
  };
  return { button, input, listeners };
}

test('toBase64 matches Node for large buffers (chunked)', () => {
  const { api } = load(() => ({ status: 200, body: {} }));
  const bytes = new Uint8Array(100_000).map((_, i) => (i * 31) % 256);
  assert.equal(api.toBase64(bytes.buffer), Buffer.from(bytes).toString('base64'));
});

test('upload sends the file as base64 JSON with PUT; oversized files never leave the browser', async () => {
  const { api, requests } = load(() => ({ status: 200, body: { skills: [{ name: 'Go' }] } }));
  const saved = await api.upload(file('cv.txt', 'Go and Rust'));
  assert.equal(saved.skills.length, 1);
  assert.equal(requests[0].url, '/api/resume');
  assert.equal(requests[0].method, 'PUT');
  assert.equal(requests[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(requests[0].body), { filename: 'cv.txt', contentBase64: Buffer.from('Go and Rust').toString('base64') });

  await assert.rejects(api.upload(file('big.docx', 'x', api.MAX_BYTES + 1)), /larger than 10 MB/);
  assert.equal(requests.length, 1);
});

test('the button opens the picker; choosing a file uploads it and relabels the button', async () => {
  const { api } = load(() => ({ status: 200, body: { skills: [{ name: 'Go' }, { name: 'AWS' }] } }));
  const { button, input, listeners } = controls();
  const statuses = [];
  let uploaded = null;
  api.attach({ button, input, onStatus: (t) => statuses.push(t), onUploaded: (r) => { uploaded = r; } });
  assert.equal(input.attrs.accept, '.pdf,.docx,.txt,.md');

  listeners['button:click']();
  assert.equal(input.clicks, 1);

  input.files = [file('cv.txt', 'Go, AWS')];
  await listeners['input:change']();
  assert.deepEqual(statuses, ['Reading your resume…', 'Resume uploaded: found 2 skills.']);
  assert.equal(uploaded.skills.length, 2);
  assert.equal(button.textContent, 'Replace resume');
  assert.equal(button.disabled, false);
  assert.equal(input.value, '', 'the same file can be chosen again');
});

test('a rejected upload shows the server message and keeps the label', async () => {
  const { api } = load(() => ({ status: 422, body: { error: 'No skills were recognized in this resume' } }));
  const { button, input, listeners } = controls();
  const statuses = [];
  let uploaded = false;
  api.attach({ button, input, onStatus: (t) => statuses.push(t), onUploaded: () => { uploaded = true; } });
  input.files = [file('cv.txt', 'gardening')];
  await listeners['input:change']();
  assert.equal(statuses.at(-1), 'Upload failed: No skills were recognized in this resume');
  assert.equal(uploaded, false);
  assert.equal(button.textContent, 'Upload resume');
});

test('both pages show the Upload resume button and load the shared module', () => {
  for (const page of ['index.html', 'resume.html']) {
    const html = fs.readFileSync(path.join(__dirname, '../public', page), 'utf8');
    assert.match(html, /<button type="button" id="resume-upload"[^>]*>\s*Upload resume\s*<\/button>/, page);
    assert.match(html, /id="resume-upload-file"/, page);
    assert.match(html, /<script src="\/js\/resumeUpload\.js"><\/script>/, page);
  }
});

test('a target job title is sent trimmed with the upload, and omitted when blank', async () => {
  const { api, requests } = load(() => ({ status: 200, body: { skills: [{ name: 'Go' }], target: { title: 'Go Engineer' } } }));
  const { button, input, listeners } = controls();
  const statuses = [];
  const targetInput = { value: '  Go Engineer ' };
  api.attach({ button, input, targetInput, onStatus: (t) => statuses.push(t), onUploaded: () => {} });
  input.files = [file('cv.txt', 'Go')];
  await listeners['input:change']();
  assert.equal(JSON.parse(requests[0].body).targetRole, 'Go Engineer');
  assert.equal(statuses.at(-1), 'Resume uploaded: found 1 skill. Compared with “Go Engineer”.');

  await api.upload(file('cv.txt', 'Go'), '   ');
  assert.equal('targetRole' in JSON.parse(requests[1].body), false);
});

test('extra buttons (the Resume page\'s Replace) open the same picker and are disabled while uploading', async () => {
  const { api } = load(() => ({ status: 200, body: { skills: [{ name: 'Go' }] } }));
  const { button, input, listeners } = controls();
  const more = { disabled: false, textContent: 'Replace', addEventListener: (e, f) => { listeners[`more:${e}`] = f; } };
  const seen = [];
  api.attach({ button, input, moreButtons: [more], onStatus: () => seen.push(more.disabled), onUploaded() {} });
  listeners['more:click']();
  assert.equal(input.clicks, 1);
  input.files = [file('cv.txt', 'Go')];
  await listeners['input:change']();
  assert.equal(seen[0], true, 'disabled while reading');
  assert.equal(more.disabled, false);
  assert.equal(more.textContent, 'Replace', 'only the main button is relabeled');
});
