import { allowedPunches, applyPunch, canPunch, stateAfterPunches } from './punch-state.ts';

describe('the punch state machine', () => {
  test('a normal day: in, break, back, out', () => {
    expect(stateAfterPunches([])).toBe('out');
    expect(stateAfterPunches(['in'])).toBe('in');
    expect(stateAfterPunches(['in', 'break_start'])).toBe('on_break');
    expect(stateAfterPunches(['in', 'break_start', 'break_end'])).toBe('in');
    expect(stateAfterPunches(['in', 'break_start', 'break_end', 'out'])).toBe('out');
  });

  test('each state offers only its valid next actions', () => {
    expect(allowedPunches('out')).toEqual(['in']);
    expect(allowedPunches('in')).toEqual(['break_start', 'out']);
    expect(allowedPunches('on_break')).toEqual(['break_end']);
  });

  test('you cannot clock out before clocking in', () => {
    expect(canPunch('out', 'out')).toBe(false);
    expect(applyPunch('out', 'out')).toBe('out');
  });

  test('you cannot clock out or clock in during a break', () => {
    expect(canPunch('on_break', 'out')).toBe(false);
    expect(canPunch('on_break', 'in')).toBe(false);
  });

  test('you cannot clock in twice', () => {
    expect(canPunch('in', 'in')).toBe(false);
  });

  test('an invalid punch in the history is ignored', () => {
    expect(stateAfterPunches(['in', 'in', 'break_end', 'out'])).toBe('out');
  });
});
