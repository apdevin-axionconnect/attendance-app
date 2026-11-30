import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { MonthlyReportRow } from './api';
import { toCsv } from './csv';

/**
 * Put at the very start of the file, this invisible mark tells Excel the
 * text is UTF-8. Without it, names with accents or non-Latin letters are
 * turned into gibberish.
 */
const UTF8_BYTE_ORDER_MARK = '﻿';

const REPORT_HEADERS = ['Name', 'Present', 'Late', 'Half days', 'Absent', 'Leave', 'Hours worked', 'Overtime hours'];

/** 485 minutes -> 8.08 hours, the form a payroll spreadsheet can add up. */
function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** The report as CSV text, one line per member. */
export function monthlyReportCsv(rows: MonthlyReportRow[]): string {
  return toCsv(
    REPORT_HEADERS,
    rows.map((row) => [
      row.full_name,
      row.present_days,
      row.late_days,
      row.half_days,
      row.absent_days,
      row.leave_days,
      toHours(row.worked_minutes),
      toHours(row.overtime_minutes),
    ]),
  );
}

/**
 * Writes the report as a CSV file and opens the phone's share sheet, so
 * the admin can send it by email, save it to Drive, and so on. `period`
 * names the file: a month ("2026-11") or a run of days ("2026-11-23-to-2026-11-29").
 */
export async function shareMonthlyReport(period: string, rows: MonthlyReportRow[]): Promise<void> {
  const month = period;
  const file = new File(Paths.cache, `attendance-${month}.csv`);
  if (file.exists) {
    file.delete();
  }
  file.create();
  file.write(UTF8_BYTE_ORDER_MARK + monthlyReportCsv(rows));

  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: `Attendance ${month}` });
  } finally {
    // The report holds staff names and hours, so it is not left lying on the phone.
    file.delete();
  }
}
