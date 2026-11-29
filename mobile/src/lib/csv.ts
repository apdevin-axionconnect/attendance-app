/**
 * Builds CSV text that spreadsheet apps open correctly (Exercise 7).
 *
 * The CSV rules that matter:
 *   - values are separated by commas, rows by line breaks
 *   - a value containing a comma, a quote or a line break is wrapped in quotes
 *   - a quote inside such a value is written twice
 */

const NEEDS_QUOTING = [',', '"', '\n', '\r'];

/** Characters that make a spreadsheet treat a cell as a formula. */
const FORMULA_STARTERS = ['=', '+', '-', '@'];

function escapeCell(value: string | number): string {
  let text = String(value);

  // A name such as "=SUM(A1)" must stay text. A leading apostrophe tells the
  // spreadsheet not to run it as a formula.
  if (typeof value === 'string' && FORMULA_STARTERS.includes(text[0])) {
    text = `'${text}`;
  }

  const mustBeQuoted = NEEDS_QUOTING.some((character) => text.includes(character));
  if (!mustBeQuoted) {
    return text;
  }
  return `"${text.split('"').join('""')}"`;
}

/** Turns a header row and data rows into CSV text. */
export function toCsv(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(','));
  // Spreadsheets expect Windows line endings in CSV files.
  return lines.join('\r\n');
}
