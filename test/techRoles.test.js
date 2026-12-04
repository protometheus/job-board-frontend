'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isTechJob } = require('../src/boards/techRoles');

const tech = (title, tags = []) => isTechJob({ title, tags });

test('excludes non-computer engineering and technician roles', () => {
  for (const title of [
    'Director of Chemical Engineering',
    'Mechanical Engineer',
    'Senior Civil Engineer',
    'Electrical Engineering Manager',
    'HVAC Technician',
    'Process Engineer II',
    'Project Engineer - Data Center',
    'Quality Assurance Technician',
    'Pharmacy Technician',
    'Field Service Engineer',
    'Civil Structural Forensic Engineer', // field word a few words before the role
    'Civil/Structural Forensic Engineering',
    'Electrical Systems Engineer',
    'Professional Engineer Civil', // field word after the role
    'Underground Transmission Engineer - U.S. Remote',
    'Engineer - Mechanical',
  ]) {
    assert.equal(tech(title), false, title);
  }
});

test('a non-computer field word does not exclude clearly computer roles', () => {
  for (const title of [
    'Process Automation Software Engineer',
    'Energy Data Engineer',
    'Manufacturing Systems Developer',
    'Software Engineer, Distribution Platform',
  ]) {
    assert.equal(tech(title), true, title);
  }
});

test('keeps software, data, infrastructure, security, design and computer-hardware roles', () => {
  for (const title of [
    'Senior Software Engineer',
    'Software Engineer, Claims Platform', // business area in the title doesn't matter
    'Staff Backend Developer',
    'Data Scientist',
    'Machine Learning Platform Engineer',
    'Site Reliability Engineer',
    'DevOps Engineer',
    'Security Engineer (Senior / Staff)',
    'Senior Product Designer, Mobile',
    'Product Manager, Payments',
    'Firmware Engineer',
    'FPGA Engineer',
    'IT Support Specialist',
    'Solutions Architect',
    'Customer Success Engineer, Advisory', // a technical role
    'Senior/Staff Java Engineers, Account Executive',
    'QA Automation Engineer',
    'Python Developer - AI Trainer', // coding AI-trainer roles are tech
  ]) {
    assert.equal(tech(title), true, title);
  }
});

test('excludes non-technical roles, even at tech companies', () => {
  for (const title of [
    'Enterprise Account Executive',
    'Customer Success Manager',
    'Senior Technical Recruiter (Contract)',
    'Senior Workers’ Compensation Claims Specialist',
    'Business Development Manager (Sponsorship)',
    'Product Marketing Manager',
    'Registered Nurse - Remote',
    'Emergency Physician - AI Trainer',
    'AI Content Reviewer, Video Annotation',
    'Cost Manager / Quantity Surveyor - Data Center Construction',
  ]) {
    assert.equal(tech(title), false, title);
  }
});

test('only board category tags (not skill tags) rescue an ambiguous title', () => {
  assert.equal(tech('Member of Staff', ['Programming']), true);
  assert.equal(tech('Member of Staff', ['DevOps and Sysadmin']), true);
  assert.equal(tech('Content Creator - YouTube', ['ai', 'python']), false);
  assert.equal(tech('Content Creator - YouTube'), false);
});
