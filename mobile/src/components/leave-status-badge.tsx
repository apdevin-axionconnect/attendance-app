import { Badge, type BadgeTone } from '@/components/ui/badge';
import type { LeaveStatus } from '@/lib/api';
import { parseCalendarDate } from '@/lib/format';

const STATUS_BADGES: Record<LeaveStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Waiting for decision', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

/** Coloured label for where a leave request stands. */
export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  return <Badge label={STATUS_BADGES[status].label} tone={STATUS_BADGES[status].tone} />;
}

/** "2026-12-01" to "2026-12-03" -> "Tue, 1 Dec to Thu, 3 Dec"; a single day is shown once. */
export function formatLeaveDates(startDate: string, endDate: string): string {
  const format = (isoDate: string) =>
    parseCalendarDate(isoDate).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return startDate === endDate ? format(startDate) : `${format(startDate)} to ${format(endDate)}`;
}
