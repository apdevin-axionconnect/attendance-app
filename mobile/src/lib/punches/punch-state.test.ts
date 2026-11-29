// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allowedPunches, applyPunch, canPunch, stateAfterPunches } from './punch-state.ts';

test('a normal day: in, break, back, out', () => {
  assert.equal(stateAfterPunches([]), 'out');
  assert.equal(stateAfterPunches(['in']), 'in');
  assert.equal(stateAfterPunches(['in', 'break_start']), 'on_break');
  assert.equal(stateAfterPunches(['in', 'break_start', 'break_end']), 'in');
  assert.equal(stateAfterPunches(['in', 'break_start', 'break_end', 'out']), 'out');
});

test('each state offers only its valid next actions', () => {
  assert.deepEqual(allowedPunches('out'), ['in']);
  assert.deepEqual(allowedPunches('in'), ['break_start', 'out']);
  assert.deepEqual(allowedPunches('on_break'), ['break_end']);
});

test('you cannot clock out before clocking in', () => {
  assert.equal(canPunch('out', 'out'), false);
  assert.equal(applyPunch('out', 'out'), 'out');
});

test('you cannot clock out or clock in during a break', () => {
  assert.equal(canPunch('on_break', 'out'), false);
  assert.equal(canPunch('on_break', 'in'), false);
});

test('an invalid punch in the history is ignored', () => {
  assert.equal(stateAfterPunches(['in', 'in', 'break_end', 'out']), 'out');
});
