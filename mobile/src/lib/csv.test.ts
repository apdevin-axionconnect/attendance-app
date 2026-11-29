// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toCsv } from './csv.ts';

test('plain values are joined with commas and rows with line breaks', () => {
  assert.equal(toCsv(['Name', 'Days'], [['Asha', 20]]), 'Name,Days\r\nAsha,20');
});

test('values with commas, quotes or line breaks are quoted', () => {
  const csv = toCsv(['Name'], [['Rao, Asha'], ['Asha "Ash" Rao'], ['two\nlines']]);
  assert.equal(csv, 'Name\r\n"Rao, Asha"\r\n"Asha ""Ash"" Rao"\r\n"two\nlines"');
});

test('a name that looks like a formula is kept as text', () => {
  assert.equal(toCsv(['Name'], [['=SUM(A1:A9)']]), "Name\r\n'=SUM(A1:A9)");
});

test('negative numbers are not mistaken for formulas', () => {
  assert.equal(toCsv(['Balance'], [[-5]]), 'Balance\r\n-5');
});
