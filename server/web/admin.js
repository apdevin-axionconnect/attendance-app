/*
 * The admin page's behaviour. Plain JavaScript, no libraries.
 *
 * It only ever READS: the board, the flagged count and the monthly report.
 * Everything a person typed or the server sent is put on the page with
 * textContent, never as HTML, so a name like "<script>" is shown as text.
 */

const STATE_LABELS = { in: 'In', on_break: 'On break', out: 'Out', not_arrived: 'Not arrived' };
const STATE_ORDER = ['in', 'on_break', 'out', 'not_arrived'];
const REPORT_COLUMNS = ['present_days', 'late_days', 'half_days', 'absent_days', 'leave_days'];
const CSV_HEADERS = ['Name', 'Contractor', 'Present', 'Late', 'Half days', 'Absent', 'Leave', 'Hours worked', 'Overtime hours'];

const elements = {
  notice: document.getElementById('notice'),
  signIn: document.getElementById('sign-in'),
  signOut: document.getElementById('sign-out'),
  dashboard: document.getElementById('dashboard'),
  organisation: document.getElementById('organisation'),
  counts: document.getElementById('counts'),
  board: document.getElementById('board'),
  flagged: document.getElementById('flagged'),
  month: document.getElementById('month'),
  report: document.getElementById('report'),
};

/** The report lines now on screen, kept for the CSV download. */
let shownReport = [];

/** Thrown when the server says the person is not signed in. */
class SignedOutError extends Error {}

/** Asks the API for JSON. The session cookie is sent because the page and the API share an address. */
async function getJson(path) {
  const response = await fetch(path, { credentials: 'same-origin' });
  if (response.status === 401) {
    throw new SignedOutError();
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body && body.message ? body.message : 'The server could not answer. Please try again.');
  }
  return body;
}

function showNotice(message) {
  elements.notice.textContent = message;
  elements.notice.hidden = message === '';
}

function showSignIn() {
  elements.signIn.hidden = false;
  elements.dashboard.hidden = true;
  elements.signOut.hidden = true;
  elements.organisation.textContent = '';
}

/** Adds a table cell holding plain text. */
function addCell(row, text, className) {
  const cell = document.createElement('td');
  cell.textContent = text;
  if (className) {
    cell.className = className;
  }
  row.append(cell);
}

/** 485 minutes -> "8.08", the form a payroll spreadsheet can add up. */
function toHours(minutes) {
  return (Math.round((minutes / 60) * 100) / 100).toFixed(2);
}

function formatTime(isoTime) {
  return isoTime ? new Date(isoTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}

async function loadBoard() {
  const [entries, flagged] = await Promise.all([getJson('/api/board'), getJson('/api/punches/flagged')]);

  elements.counts.replaceChildren(
    ...STATE_ORDER.map((state) => {
      const tile = document.createElement('div');
      tile.className = 'count';
      const number = document.createElement('strong');
      number.textContent = String(entries.filter((entry) => entry.state === state).length);
      tile.append(number, STATE_LABELS[state]);
      return tile;
    }),
  );

  elements.board.replaceChildren(
    ...entries.map((entry) => {
      const row = document.createElement('tr');
      addCell(row, entry.full_name);
      addCell(row, STATE_LABELS[entry.state], `state-${entry.state}`);
      addCell(row, formatTime(entry.since));
      return row;
    }),
  );

  elements.flagged.textContent =
    flagged.length === 0
      ? 'No flagged punches are waiting for review.'
      : `${flagged.length} flagged ${flagged.length === 1 ? 'punch is' : 'punches are'} waiting. Review them in the app.`;
}

async function loadReport() {
  shownReport = await getJson(`/api/reports/monthly?month=${elements.month.value}`);
  elements.report.replaceChildren(
    ...shownReport.map((line) => {
      const row = document.createElement('tr');
      addCell(row, line.full_name);
      addCell(row, line.contractor_name || '');
      REPORT_COLUMNS.forEach((column) => addCell(row, String(line[column]), 'number'));
      addCell(row, toHours(line.worked_minutes), 'number');
      addCell(row, toHours(line.overtime_minutes), 'number');
      return row;
    }),
  );
}

/** Characters that make a spreadsheet treat a cell as a formula. */
const FORMULA_STARTERS = ['=', '+', '-', '@'];

/**
 * One CSV field: quoted when it holds a comma, a quote or a line break, with
 * quotes doubled. A name such as "=SUM(A1)" must stay text, so text that
 * starts like a formula gets a leading apostrophe. Numbers are left alone.
 */
function csvField(value) {
  let text = String(value);
  if (typeof value === 'string' && FORMULA_STARTERS.includes(text[0])) {
    text = `'${text}`;
  }
  const needsQuotes = text.includes(',') || text.includes('"') || text.includes('\n');
  return needsQuotes ? `"${text.split('"').join('""')}"` : text;
}

function downloadCsv() {
  const lines = shownReport.map((line) =>
    [
      line.full_name,
      line.contractor_name || '',
      ...REPORT_COLUMNS.map((column) => line[column]),
      Number(toHours(line.worked_minutes)),
      Number(toHours(line.overtime_minutes)),
    ]
      .map(csvField)
      .join(','),
  );
  // The mark at the start tells Excel the text is UTF-8, so names with accents survive.
  const file = new Blob(['﻿' + [CSV_HEADERS.join(','), ...lines].join('\r\n')], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `attendance-${elements.month.value}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Loads everything, or shows the sign-in form if there is no session. */
async function start() {
  showNotice('');
  try {
    const membership = await getJson('/api/membership');
    if (!membership || membership.role === 'staff') {
      showSignIn();
      showNotice('This page is for admins and managers. Staff see their attendance in the app.');
      return;
    }
    elements.organisation.textContent = membership.org_name;
    elements.signIn.hidden = true;
    elements.signOut.hidden = false;
    elements.dashboard.hidden = false;
    await Promise.all([loadBoard(), loadReport()]);
  } catch (error) {
    if (error instanceof SignedOutError) {
      showSignIn();
    } else {
      showNotice(error.message);
    }
  }
}

elements.signIn.addEventListener('submit', async (event) => {
  event.preventDefault();
  showNotice('');
  const response = await fetch('/api/auth/sign-in/email', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value,
    }),
  });
  if (response.status === 401) {
    showNotice('That email and password do not match. Please try again.');
    return;
  }
  if (!response.ok) {
    // For example, the page was opened at a different address from the one the server is set up with.
    showNotice('Could not sign in from this address. Open this page at the address the app uses for the server.');
    return;
  }
  document.getElementById('password').value = '';
  start();
});

elements.signOut.addEventListener('click', async () => {
  await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'same-origin' });
  showSignIn();
});

document.getElementById('refresh').addEventListener('click', () => loadBoard().catch((error) => showNotice(error.message)));
document.getElementById('download').addEventListener('click', downloadCsv);
elements.month.addEventListener('change', () => loadReport().catch((error) => showNotice(error.message)));

// The month box starts on the current month, written "YYYY-MM".
const today = new Date();
elements.month.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

start();
