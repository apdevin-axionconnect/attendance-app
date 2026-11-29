// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  validateEmail,
  validateGraceMinutes,
  validateFullName,
  validateInviteCode,
  validateOrganisationName,
  validatePassword,
  validateRadius,
  validateTimeOfDay,
} from './validation.ts';

test('accepts well-formed input', () => {
  assert.equal(validateFullName('Asha Rao'), null);
  assert.equal(validateEmail('  asha.rao@company.co.in '), null);
  assert.equal(validatePassword('12345678'), null);
});

test('rejects a missing or one-letter name', () => {
  assert.notEqual(validateFullName(''), null);
  assert.notEqual(validateFullName('  A  '), null);
});

test('rejects malformed emails', () => {
  const malformed = ['', 'asha', 'asha@', '@company.com', 'asha@company', 'asha@company.', 'asha@.com', 'a@b@c.com', 'asha rao@company.com'];
  for (const email of malformed) {
    assert.notEqual(validateEmail(email), null, `expected "${email}" to be rejected`);
  }
});

test('rejects a short password', () => {
  assert.notEqual(validatePassword('1234567'), null);
});

test('checks organisation names and invite codes', () => {
  assert.equal(validateOrganisationName('Sunrise Bakery'), null);
  assert.notEqual(validateOrganisationName(' '), null);
  assert.notEqual(validateOrganisationName('x'.repeat(81)), null);
  assert.equal(validateInviteCode(' ab12cd34 '), null);
  assert.notEqual(validateInviteCode('   '), null);
});

test('checks sites and shifts', () => {
  assert.equal(validateRadius('100'), null);
  assert.notEqual(validateRadius('19'), null);
  assert.notEqual(validateRadius('5001'), null);
  assert.notEqual(validateRadius('12.5'), null);
  assert.notEqual(validateRadius(''), null);

  assert.equal(validateTimeOfDay('09:30'), null);
  assert.equal(validateTimeOfDay('23:59'), null);
  for (const bad of ['', '9:30', '24:00', '09:60', '0930', 'ab:cd', '09:30:00']) {
    assert.notEqual(validateTimeOfDay(bad), null, `expected "${bad}" to be rejected`);
  }

  assert.equal(validateGraceMinutes('0'), null);
  assert.notEqual(validateGraceMinutes('121'), null);
});
