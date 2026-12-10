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
   * Wires a button to a hidden <input type="file">, and optionally a drop zone.
   * targetInput is optional: a text box with a job title to compare the resume with.
   * moreButtons (e.g. the Resume page's Replace) open the same picker and are disabled during an upload too.
   * @param {{ button: HTMLButtonElement, input: HTMLInputElement, targetInput?: HTMLInputElement, dropZone?: HTMLElement,
   *           moreButtons?: HTMLButtonElement[], onStatus: (text: string) => void, onUploaded: (resume) => void }} opts
   */
  function attach({ button, input, targetInput, dropZone, moreButtons = [], onStatus, onUploaded }) {
    const buttons = [button, ...moreButtons];
    const setDisabled = (on) => buttons.forEach((b) => { b.disabled = on; });
    async function send(file) {
      setDisabled(true);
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
        setDisabled(false);
        input.value = '';
      }
    }

    input.setAttribute('accept', ACCEPT);
    for (const b of buttons) b.addEventListener('click', () => input.click());
    input.addEventListener('change', () => (input.files[0] ? send(input.files[0]) : undefined));
    if (dropZone) attachDrop(dropZone, send, onStatus);
  }

  /** Drag a file onto the zone to upload it; only one file, of an accepted type. */
  function attachDrop(zone, send, onStatus) {
    const over = (on) => zone.classList.toggle('drag-over', on);
    zone.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      over(true);
    });
    zone.addEventListener('dragleave', (event) => {
      if (!zone.contains(event.relatedTarget)) over(false);
    });
    zone.addEventListener('drop', (event) => {
      event.preventDefault();
      over(false);
      const files = [...event.dataTransfer.files];
      if (files.length !== 1) return onStatus('Drop one file: your resume.');
      if (!accepted(files[0].name)) return onStatus('Upload a PDF, Word (.docx), .txt or .md file.');
      send(files[0]);
    });
  }

  const accepted = (name) => ACCEPT.split(',').some((ext) => name.toLowerCase().endsWith(ext));

  return { MAX_BYTES, toBase64, upload, setLabel, attach, accepted };
})();
