'use strict';

// One-click resume upload, shared by the Job Boards and Resume pages: a button
// opens a hidden file picker, and choosing a file uploads it straight away.
// The file goes to the backend as base64 in JSON (state changes are JSON-only);
// the backend keeps only the interpretation, never the file or its text.

window.JobResumeUpload = (() => {
  const MAX_BYTES = 10 * 1024 * 1024;
  const ACCEPT = '.pdf,.docx,.txt,.md';

  /** Base64 without building one huge argument list (String.fromCharCode has a cap). */
  function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  /** Uploads a File; resolves to the saved interpretation or rejects with the server's message. */
  async function upload(file, targetRole = '') {
    if (file.size > MAX_BYTES) throw new Error('That file is larger than 10 MB.');
    const payload = { filename: file.name, contentBase64: toBase64(await file.arrayBuffer()) };
    const target = targetRole.trim();
    if (target) payload.targetRole = target;
    const res = await fetch('/api/resume', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  }

  /** "Upload resume" before one is saved, "Replace resume" after. */
  function setLabel(button, hasResume) {
    button.textContent = hasResume ? 'Replace resume' : 'Upload resume';
  }

  /**
   * Wires a button to a hidden <input type="file">.
   * targetInput is optional: a text box with a job title to compare the resume with.
   * @param {{ button: HTMLButtonElement, input: HTMLInputElement, targetInput?: HTMLInputElement,
   *           onStatus: (text: string) => void, onUploaded: (resume) => void }} opts
   */
  function attach({ button, input, targetInput, onStatus, onUploaded }) {
    input.setAttribute('accept', ACCEPT);
    button.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      button.disabled = true;
      onStatus('Reading your resume…');
      try {
        const resume = await upload(file, targetInput ? targetInput.value : '');
        setLabel(button, true);
        const n = resume.skills.length;
        const compared = resume.target ? ` Compared with “${resume.target.title}”.` : '';
        onStatus(`Resume uploaded: found ${n} skill${n === 1 ? '' : 's'}.${compared}`);
        onUploaded(resume);
      } catch (err) {
        onStatus(`Upload failed: ${err.message}`);
      } finally {
        button.disabled = false;
        input.value = '';
      }
    });
  }

  return { MAX_BYTES, toBase64, upload, setLabel, attach };
})();
