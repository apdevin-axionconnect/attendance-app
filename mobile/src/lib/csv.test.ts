import { toCsv } from './csv.ts';

describe('toCsv', () => {
  test('plain values are joined with commas and rows with line breaks', () => {
    expect(toCsv(['Name', 'Days'], [['Asha', 20]])).toBe('Name,Days\r\nAsha,20');
  });

  test('values with commas, quotes or line breaks are quoted', () => {
    const csv = toCsv(['Name'], [['Rao, Asha'], ['Asha "Ash" Rao'], ['two\nlines']]);

    expect(csv).toBe('Name\r\n"Rao, Asha"\r\n"Asha ""Ash"" Rao"\r\n"two\nlines"');
  });

  test('a name that looks like a formula is kept as text', () => {
    expect(toCsv(['Name'], [['=SUM(A1:A9)']])).toBe("Name\r\n'=SUM(A1:A9)");
    expect(toCsv(['Name'], [['@cmd']])).toBe("Name\r\n'@cmd");
  });

  test('negative numbers are not mistaken for formulas', () => {
    expect(toCsv(['Balance'], [[-5]])).toBe('Balance\r\n-5');
  });

  test('a report with no rows is just the header', () => {
    expect(toCsv(['Name', 'Days'], [])).toBe('Name,Days');
  });
});
