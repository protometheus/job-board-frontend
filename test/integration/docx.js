'use strict';

const zlib = require('node:zlib');

// A made-up resume; no real person's data.
const RESUME_LINES = [
  'Jane Doe', 'jane.doe@example.com', '555-010-0100', '',
  'Summary', 'Backend engineer with 7 years of experience building Go services.', '',
  'Experience', 'Senior Backend Engineer, Example Corp',
  '- Built Go and PostgreSQL services on AWS, cutting latency by 40%.',
  '- Led a team of 4 engineers and ran Docker and Kubernetes in production.', '',
  'Skills', 'Go, PostgreSQL, AWS, Docker, Kubernetes, Python', '',
  'Education', 'B.S. Computer Science',
];

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A minimal Word file (a zip holding word/document.xml) with one paragraph per line. */
function makeDocx(lines = RESUME_LINES) {
  const paragraphs = lines.map((l) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(l)}</w:t></w:r></w:p>`).join('');
  const xml = Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs + '</w:body></w:document>');
  const name = Buffer.from('word/document.xml');
  const data = zlib.deflateRawSync(xml);
  const crc = crc32(xml);
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  // version needed, flags, method (deflate), time, date, then the sizes and the name length.
  const common = [u16(20), u16(0), u16(8), u16(0), u16(0), u32(crc), u32(data.length), u32(xml.length), u16(name.length), u16(0)];
  const local = Buffer.concat([Buffer.from('PK\x03\x04'), ...common, name, data]);
  const central = Buffer.concat([Buffer.from('PK\x01\x02'), u16(20), ...common,
    u16(0), u16(0), u16(0), u32(0), u32(0), name]); // comment, disk, internal attrs, external attrs, local offset
  const end = Buffer.concat([Buffer.from('PK\x05\x06'), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length), u16(0)]);
  return Buffer.concat([local, central, end]);
}

module.exports = { makeDocx, RESUME_LINES };
