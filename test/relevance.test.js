'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuery, relevance, tokenize } = require('../src/boards/relevance');

const job = (title, searchText = title.toLowerCase(), tags = []) => ({ title, searchText, tags });
const score = (q, j) => relevance(j, buildQuery(q));

test('whole-word matching with suffixes: engineer ↔ engineering, java ≠ javascript', () => {
  assert.ok(score('engineer', job('VP, Software Engineering')) > 0);
  assert.ok(score('engineer', job('Engineers wanted')) > 0);
  assert.equal(score('java', job('JavaScript Developer')), 0);
  assert.ok(score('java', job('Senior Java Developer')) > 0);
});

test('synonyms: software engineer finds Software Developer; frontend finds front-end', () => {
  assert.ok(score('software engineer', job('Senior Software Developer')) > 0);
  assert.ok(score('frontend developer', job('Front-End Engineer')) > 0);
  assert.ok(score('machine learning', job('ML Engineer')) > 0);
  assert.deepEqual(tokenize('Senior Machine Learning Engineer'), ['machine learning', 'senior', 'engineer']);
});

test('seniority words are a bonus, not a requirement', () => {
  const plain = job('Software Engineer');
  const senior = job('Senior Software Engineer');
  assert.ok(score('senior software engineer', plain) > 0);
  assert.ok(score('senior software engineer', senior) > score('senior software engineer', plain));
});

test('filler words are ignored', () => {
  assert.ok(score('remote software engineer jobs', job('Software Engineer')) > 0);
});

test('multi-term queries need a title match: description-only mentions do not count', () => {
  const designer = job('Product Designer', 'product designer we build software with great engineers');
  assert.equal(score('software engineer', designer), 0);
  const sales = job('Sales Engineer', 'sales engineer for our software platform');
  assert.ok(score('software engineer', sales) > 0, 'one term in title + the other in the description');
});

test('single-term matches outside the title need a tag or repeated mention', () => {
  const once = job('Backend Engineer', 'backend engineer we sometimes use python');
  const twice = job('Backend Engineer', 'backend engineer python services, python tooling');
  // normalizeBoardJob() always includes tags in searchText.
  const tagged = job('Backend Engineer', 'backend engineer python', ['python']);
  assert.equal(score('python', once), 0);
  assert.ok(score('python', twice) > 0);
  assert.ok(score('python', tagged) > 0);
});

test('exact phrase in the title ranks highest', () => {
  const exact = job('Staff Software Engineer');
  const scattered = job('Engineer, Software Platform');
  assert.ok(score('software engineer', exact) > score('software engineer', scattered));
});
