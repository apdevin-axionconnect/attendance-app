import {
  validateEmail,
  validateFullName,
  validateGraceMinutes,
  validateInviteCode,
  validateOrganisationName,
  validatePassword,
  validateRadius,
  validateShiftName,
  validateSiteName,
  validateTimeOfDay,
} from './validation.ts';

describe('account forms', () => {
  test('well-formed input passes', () => {
    expect(validateFullName('Asha Rao')).toBeNull();
    expect(validateEmail('  asha.rao@company.co.in ')).toBeNull();
    expect(validatePassword('12345678')).toBeNull();
  });

  test('a missing or one-letter name is rejected', () => {
    expect(validateFullName('')).not.toBeNull();
    expect(validateFullName('  A  ')).not.toBeNull();
  });

  test.each(['', 'asha', 'asha@', '@company.com', 'asha@company', 'asha@company.', 'asha@.com', 'a@b@c.com', 'asha rao@company.com'])(
    'the malformed email "%s" is rejected',
    (email) => {
      expect(validateEmail(email)).not.toBeNull();
    },
  );

  test('a password shorter than 8 characters is rejected', () => {
    expect(validatePassword('1234567')).not.toBeNull();
  });
});

describe('organisation forms', () => {
  test('organisation names must be between 2 and 80 characters', () => {
    expect(validateOrganisationName('Sunrise Bakery')).toBeNull();
    expect(validateOrganisationName(' ')).not.toBeNull();
    expect(validateOrganisationName('x'.repeat(81))).not.toBeNull();
  });

  test('an invite code only has to be non-empty; the server decides if it is right', () => {
    expect(validateInviteCode(' ab12cd34 ')).toBeNull();
    expect(validateInviteCode('   ')).not.toBeNull();
  });
});

describe('site forms', () => {
  test('a site needs a name', () => {
    expect(validateSiteName('Main shop')).toBeNull();
    expect(validateSiteName(' ')).not.toBeNull();
  });

  test('the radius must be a whole number from 20 to 5000', () => {
    expect(validateRadius('20')).toBeNull();
    expect(validateRadius('5000')).toBeNull();
    for (const bad of ['19', '5001', '12.5', '', 'fifty']) {
      expect(validateRadius(bad)).not.toBeNull();
    }
  });
});

describe('shift forms', () => {
  test('a shift needs a name', () => {
    expect(validateShiftName('Day shift')).toBeNull();
    expect(validateShiftName('')).not.toBeNull();
  });

  test('times are written HH:MM on the 24-hour clock', () => {
    expect(validateTimeOfDay('09:30')).toBeNull();
    expect(validateTimeOfDay('23:59')).toBeNull();
  });

  test.each(['', '9:30', '24:00', '09:60', '0930', 'ab:cd', '09:30:00'])('the time "%s" is rejected', (time) => {
    expect(validateTimeOfDay(time)).not.toBeNull();
  });

  test('the grace period must be a whole number from 0 to 120', () => {
    expect(validateGraceMinutes('0')).toBeNull();
    expect(validateGraceMinutes('120')).toBeNull();
    expect(validateGraceMinutes('121')).not.toBeNull();
    expect(validateGraceMinutes('-1')).not.toBeNull();
  });
});
