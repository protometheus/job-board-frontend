'use strict';

/**
 * Minimal RSS 2.0 item parser for flat feeds (one level of child elements per
 * <item>). Values are returned raw (entities still encoded); callers pass them
 * through normalizeBoardJob(), which decodes and sanitizes.
 */
function parseRssItems(xml, fields) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRe.exec(xml)) !== null) {
    const body = match[1];
    const item = {};
    for (const field of fields) {
      const m = body.match(new RegExp(`<${field}(?:\\s[^>]*)?>([\\s\\S]*?)</${field}>`));
      if (m) item[field] = m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
    }
    items.push(item);
  }
  return items;
}

module.exports = { parseRssItems };
