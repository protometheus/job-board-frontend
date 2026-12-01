'use strict';

/**
 * US-only policy: every job board result must be explicitly open to the
 * United States. Boards describe eligibility as free text ("USA Only",
 * "US Only", "Canada, United States", "Austin, TX", "Maine"), so we match on
 * that text. Boards without a location field get one inferred from explicit
 * phrases in the description (inferUsLocation).
 *
 * Deliberately excluded: "Worldwide"/"Anywhere" (not US-specific) and regions
 * like "Latin America" that merely contain the word "America".
 */

const NOT_US_REGIONS = /\b(latin|south|central)\s+america\b/gi;
// Letter lookarounds instead of \b so "U.S." (ending in a period) still matches.
const US_PATTERN = /(?<![a-z])(usa|u\.s\.(a\.)?|us|united states( of america)?|america|americas|north america)(?![a-z])/i;

const STATE_NAMES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida',
  'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine',
  'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska',
  'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio',
  'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas',
  'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming', 'District of Columbia',
];
const STATE_NAME_PATTERN = new RegExp(`\\b(${STATE_NAMES.join('|')})\\b`, 'i');
// "Austin, TX" style. Case-sensitive so words like "in", "or", "me" never match.
const STATE_CODE_PATTERN =
  /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;
// Cities that are unambiguous without a state.
const US_CITIES = /\b(san francisco|new york city|nyc|los angeles|seattle|boston|chicago|austin|denver|atlanta|silicon valley|bay area)\b/i;

function isUsLocation(location) {
  if (!location) return false;
  const text = String(location).replace(NOT_US_REGIONS, ' ');
  return US_PATTERN.test(text) || STATE_NAME_PATTERN.test(text) || STATE_CODE_PATTERN.test(text) || US_CITIES.test(text);
}

// Country/region-level segments ("USA Only", "Canada", "LATAM", "USA timezones").
const REGION_SEGMENT = /^(usa?|u\.s\.(a\.)?|united states( of america)?|america|americas|north america|canada|mexico|latam|latin america|south america|europe|emea|apac|uk|worldwide|anywhere)( only| timezones?)?$/i;

/**
 * True when a US-eligible job isn't tied to a particular state or city
 * (e.g. "USA Only", "Canada, United States"), so it's open to someone anywhere
 * in the US.
 */
function isNationwideUs(location) {
  if (!isUsLocation(location)) return false;
  return String(location)
    .split(/[,;/|]+/)
    .map((s) => s.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .every((segment) => REGION_SEGMENT.test(segment));
}

/** "USA", "US", "United States", "America" typed into the location box. */
function isUsAlias(text) {
  return /^(usa?|u\.s\.a?\.?|united states( of america)?|america)$/i.test(String(text).trim());
}

/**
 * For boards without a location field: find an explicit US-eligibility phrase
 * in the description and return it as the location ("Remote (US)",
 * "US-based", "Location: Austin, TX"). Returns '' when there's no explicit
 * statement, so the job is excluded rather than guessed.
 */
const US_WORD = '(?:united states|u\\.s\\.a?\\.?|USA|US)';
const INFER_PATTERNS = [
  new RegExp(`\\blocation\\s*[:\\-–]\\s*([^\\n.;|]{2,80})`, 'i'),
  new RegExp(`\\b(remote\\s*[(\\-–,:/]\\s*${US_WORD}(?:\\s*only)?\\)?)`, 'i'),
  new RegExp(`\\b(${US_WORD}[- ](?:based|only|remote))\\b`, 'i'),
  new RegExp(`\\b(?:reside|residing|live|living|located|based|authorized to work)\\s+(?:in|within)\\s+the\\s+(${US_WORD})\\b`, 'i'),
  new RegExp(`\\b(anywhere in the ${US_WORD})\\b`, 'i'),
];

function inferUsLocation(text) {
  if (!text) return '';
  const sample = String(text).slice(0, 4000);
  for (const pattern of INFER_PATTERNS) {
    const m = sample.match(pattern);
    if (m && isUsLocation(m[1])) return m[1].trim().slice(0, 80);
  }
  return '';
}

module.exports = { isUsLocation, isUsAlias, isNationwideUs, inferUsLocation };
