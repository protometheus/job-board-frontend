'use strict';

/**
 * Tech-only policy: the Job Boards tab is for computer/tech roles. A job is
 * kept only if its title is a tech role, decided in this order:
 *
 *   1. Non-computer engineering or technician roles → excluded
 *      ("Director of Chemical Engineering", "HVAC Technician").
 *   2. A core tech role (software/data/ML/devops/security/design/…) → kept,
 *      even if the title also mentions a business area ("Software Engineer, Claims").
 *   3. A non-technical role (sales, recruiting, nursing, claims, …) → excluded.
 *   4. A broader tech signal in the title (IT, cloud, a language, …) → kept.
 *   5. Otherwise, kept only if the board itself tagged it as a tech category.
 *
 * Computer-related hardware roles (embedded, firmware, FPGA, ASIC, hardware) count as tech.
 */

const ENGINEERING_FIELDS = [
  'chemical', 'mechanical', 'civil', 'structural', 'electrical', 'petroleum', 'nuclear', 'biomedical',
  'process', 'manufacturing', 'industrial', 'environmental', 'geotechnical', 'mining', 'aerospace',
  'automotive', 'materials', 'hvac', 'plumbing', 'construction', 'piping', 'packaging', 'mechatronics',
  'metallurgical', 'power', 'energy', 'water', 'wastewater', 'transportation', 'traffic', 'highway', 'marine',
  'naval', 'agricultural', 'textile', 'welding', 'tooling', 'facilities', 'field service', 'maintenance',
  'quality control', 'process safety', 'clinical', 'medical device', 'biotech', 'pharmaceutical', 'drilling',
  'reservoir', 'refinery', 'plant', 'substation', 'rf', 'antenna', 'optical', 'acoustic', 'thermal',
  'mechanical design', 'project', 'geological', 'petrochemical', 'electromechanical', 'controls',
  'transmission', 'distribution', 'utility', 'utilities', 'underground', 'professional',
];
// The field may be a few words before the role: "Civil / Structural Forensic Engineer".
const NON_COMPUTER_ENGINEERING = new RegExp(
  `\\b(?:${ENGINEERING_FIELDS.join('|')})\\b(?:[\\s/&,-]+[\\w-]+){0,3}?[\\s/&,-]+(?:engineers?|engineering|technicians?|technologists?|designers?|drafters?)\\b`,
  'i'
);
// Field word right after the role: "Professional Engineer Civil", "Engineer - Mechanical".
const NON_COMPUTER_ENGINEERING_AFTER = new RegExp(
  `\\b(?:engineers?|engineering)\\b[\\s,/–-]+(?:${ENGINEERING_FIELDS.join('|')})\\b`,
  'i'
);
// …unless the title is clearly computer work ("Process Automation Software Engineer").
const COMPUTER_WORD =
  /\b(?:software|data (?:engineers?|scientists?|analysts?|platform|pipelines?)|ml|ai|cloud|devops|platform|security|firmware|embedded|network|web|mobile|full[- ]?stack|front[- ]?end|back[- ]?end|developers?)\b/i;
const NON_TECH_TECHNICIAN =
  /\b(?:pharmacy|surgical|veterinary|vet|lab|laboratory|nail|automotive|hvac|maintenance|medical|radiolog\w*|ultrasound|sterile processing|dental|ophthalmic|psychiatric|ekg|emt|ct|mri|x-ray|quality(?: assurance| control)?|qa|qc|manufacturing|production|assembly)\s+tech(?:nicians?|nologists?)?\b/i;

// Gig work rating/teaching AI models, unless it's a coding role ("Python Developer - AI Trainer").
const AI_TRAINER =
  /\b(?:ai|ml)\b.*\b(?:trainers?|tutors?|raters?|evaluators?|annotators?|annotation|reviewers?)\b|\b(?:data annotation|annotators?|raters?)\b/i;
const CODING_ROLE = /\b(?:developer|engineer|programmer|coder|software|data scientist)s?\b/i;

const CORE_TECH = new RegExp(
  [
    // Any "engineer" that survived the non-computer check above, e.g. "Customer Success Engineer".
    'engineers?', 'software', 'developers?', 'programmers?', 'coders?', 'swe', 'sdet', 'sre', 'site reliability',
    'devops', 'devsecops', 'mlops', 'dataops', 'full[- ]?stack', 'front[- ]?end', 'back[- ]?end',
    'web (?:developer|engineer)', 'mobile', 'ios', 'android', 'data (?:engineer|scientist|analyst|architect|platform)',
    'machine learning', 'ml', 'ai', 'llm', 'nlp', 'computer vision', 'deep learning', 'research (?:engineer|scientist)',
    'cloud', 'infrastructure', 'platform (?:engineer|architect)', 'security (?:engineer|analyst|architect)',
    'cyber ?security', 'appsec', 'infosec', 'penetration', 'qa', 'test automation', 'quality assurance',
    'solutions? (?:engineer|architect)', 'sales engineer', 'forward deployed', 'systems? (?:engineer|administrator|architect)',
    'network (?:engineer|administrator)', 'database', 'dba', 'embedded', 'firmware', 'fpga', 'asic', 'hardware',
    'blockchain', 'smart contract', 'solidity', 'game (?:developer|engineer|designer)',
    'ux', 'ui', 'user experience', 'product designer', 'interaction designer', 'visual designer', 'web designer',
    'product (?:manager|owner)', 'technical (?:program|project|product) manager', 'engineering manager',
    'tech(?:nical)? lead', 'cto', 'vp,? (?:of )?engineering', 'head of (?:engineering|data|ai|product)',
    'director,? (?:of )?(?:engineering|software|data|ai|product)', 'technical writer', 'developer (?:advocate|relations)',
    'support engineer', 'it (?:support|specialist|administrator|manager)', 'help ?desk',
  ].join('|'),
  'i'
);
const CORE_TECH_PATTERN = new RegExp(`\\b(?:${CORE_TECH.source})\\b`, 'i');

const NON_TECH_ROLE =
  /\b(?:recruit(?:er|ing)|talent acquisition|sourcer|account executive|account manager|sales (?:rep(?:resentative)?|manager|director|development|associate|specialist)|business development|customer success|customer service|marketing|copywriter|construction|surveyor|estimator|content (?:writer|marketing)|nurse|physician|therapist|pharmacist|counselor|teacher|tutor|attorney|lawyer|paralegal|accountant|bookkeeper|claims|underwriter|loan officer|insurance agent|driver|warehouse|cashier|retail|chef|cook|caregiver|dental|veterinar\w*|liaison|executive assistant|office manager|receptionist|hr (?:generalist|manager|business partner)|payroll|interior designer|fashion designer)\b/i;

const BROAD_TECH =
  /\b(?:engineer(?:s|ing)?|architect|technical|technology|it|cloud|aws|azure|gcp|kubernetes|python|java|javascript|typescript|golang|rust|ruby|rails|php|laravel|react|vue|angular|node(?:\.js)?|\.net|c\+\+|c#|scala|kotlin|swift|django|salesforce|sap|erp|crm|analytics|business intelligence|bi|data|automation|api|integration|implementation|crypto|web3|saas|devrel|scrum master|agile coach|designer|design (?:director|lead|manager))\b/i;

// Board *category* tags only (whole tag), not skill tags like "ai" or "python" that non-tech jobs also carry.
const TECH_CATEGORY_TAG =
  /^(?:programming|software development|development|engineering|devops(?: and sysadmin)?|sysadmin|design|ux|ui|data|data science|it|qa|security|laravel|crypto|full[- ]stack|front[- ]end|back[- ]end)$/i;

/** @param {{ title: string, tags?: string[] }} job */
function isTechJob(job) {
  const title = String(job.title || '');
  const nonComputerField = NON_COMPUTER_ENGINEERING.test(title) || NON_COMPUTER_ENGINEERING_AFTER.test(title);
  if (nonComputerField && !COMPUTER_WORD.test(title)) return false;
  if (NON_TECH_TECHNICIAN.test(title)) return false;
  if (AI_TRAINER.test(title) && !CODING_ROLE.test(title)) return false;
  if (CORE_TECH_PATTERN.test(title)) return true;
  if (NON_TECH_ROLE.test(title)) return false;
  if (BROAD_TECH.test(title)) return true;
  return (job.tags || []).some((tag) => TECH_CATEGORY_TAG.test(String(tag).trim()));
}

module.exports = { isTechJob };
