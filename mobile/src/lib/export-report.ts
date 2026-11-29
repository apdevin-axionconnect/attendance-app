import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { MonthlyReportRow } from './api';
import { toCsv } from './csv';

const REPORT_HEADERS = ['Name', 'Present', 'Late', 'Half days', 'Absent', 'Leave', 'Hours worked', 'Overtime hours'];

/** 485 minutes -> 8.08 hours, the form a payroll spreadsheet can add up. */
function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/**
 * Writes the monthly report as a CSV file and opens the phone's share
 * sheet, so the admin can send it by email, save it to Drive, and so on.
 */
export async function shareMonthlyReport(month: string, rows: MonthlyReportRow[]): Promise<void> {
  const csv = toCsv(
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

  const file = new File(Paths.cache, `attendance-${month}.csv`);
  if (file.exists) {
    file.delete();
  }
  file.create();
  file.write(csv);

  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: `Attendance ${month}` });
}
