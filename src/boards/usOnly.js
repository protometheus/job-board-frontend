'use strict';

/**
 * US-only policy: every job board result must be explicitly open to the
 * United States. Boards describe eligibility as free text ("USA Only",
 * "US Only", "Canada, United States", "Americas, LATAM, Canada, USA timezones"),
 * so we match on that text.
 *
 * Deliberately excluded: "Worldwide"/"Anywhere" (not US-specific) and regions
 * like "Latin America" that merely contain the word "America".
 */

const NOT_US_REGIONS = /\b(latin|south|central)\s+america\b/gi;
// Letter lookarounds instead of \b so "U.S." (ending in a period) still matches.
const US_PATTERN = /(?<![a-z])(usa|u\.s\.(a\.)?|us|united states( of america)?|america|americas|north america)(?![a-z])/i;

function isUsLocation(location) {
  if (!location) return false;
  return US_PATTERN.test(String(location).replace(NOT_US_REGIONS, ' '));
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

module.exports = { isUsLocation, isUsAlias, isNationwideUs };
