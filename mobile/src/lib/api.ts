/**
 * Every call the app makes to the server, as named functions with typed
 * answers. Screens import from here and never build a URL themselves.
 * The sending itself (timeouts, errors, the session) is in api-client.ts.
 */
import { request } from './api-client';
import { API_URL } from './env';
import type { PunchType, ServerPunch } from './punches/types';
import type { MemberRole, MemberStatus } from './roles';

export { ApiError, getSessionCookie, NetworkError, onForbidden, request } from './api-client';

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  created_at: string;
};

/** The signed-in user's place in their organisation. */
export type Membership = {
  id: string;
  org_id: string;
  org_name: string;
  role: MemberRole;
  /** Only sent to admins and managers; null for staff. */
  invite_code: string | null;
};

/** One row of the admin's member list. */
export type Member = {
  id: string;
  full_name: string;
  role: MemberRole;
  status: MemberStatus;
  joined_at: string;
  /** True once the person has clocked in from a phone, which is then remembered as theirs. */
  has_phone: boolean;
};

export function fetchMyProfile(): Promise<Profile> {
  return request('GET', '/api/me');
}

/** Resolves to null when the user has not created or joined an organisation yet. */
export function fetchMyMembership(): Promise<Membership | null> {
  return request('GET', '/api/membership');
}

/**
 * The timezone is the phone's own, such as "Asia/Kolkata". The server uses
 * it to decide what "today" means for this organisation.
 */
export function createOrganisation(name: string, timezone: string): Promise<void> {
  return request('POST', '/api/organisations', { name, timezone });
}

/** Replaces the invite code, so the old one stops working. Admins only. */
export function rotateInviteCode(): Promise<{ invite_code: string }> {
  return request('POST', '/api/organisations/invite-code');
}

export function joinOrganisation(code: string): Promise<void> {
  return request('POST', '/api/organisations/join', { code });
}

export function fetchMembers(): Promise<Member[]> {
  return request('GET', '/api/members');
}

export function updateMember(
  membershipId: string,
  change: { role?: MemberRole; status?: MemberStatus },
): Promise<void> {
  return request('PATCH', `/api/members/${membershipId}`, change);
}

// ---------------------------------------------------------------------
// Sites (Exercise 3)
// ---------------------------------------------------------------------

/** A work location with a circular geofence. */
export type Site = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
};

/** A site as the admin sees it in the Sites tab. */
export type ManagedSite = Site & {
  is_active: boolean;
  assigned_count: number;
};

export type SiteMember = {
  membership_id: string;
  full_name: string;
  role: MemberRole;
  is_assigned: boolean;
};

export type SiteDetail = Site & {
  is_active: boolean;
  members: SiteMember[];
};

export function fetchSites(): Promise<ManagedSite[]> {
  return request('GET', '/api/sites');
}

/** The active sites the signed-in user may clock in at. */
export function fetchMySites(): Promise<Site[]> {
  return request('GET', '/api/my-sites');
}

export function createSite(site: Omit<Site, 'id'>): Promise<Site> {
  return request('POST', '/api/sites', site);
}

export function fetchSiteDetail(siteId: string): Promise<SiteDetail> {
  return request('GET', `/api/sites/${siteId}`);
}

export function setSiteAssignment(siteId: string, membershipId: string, isAssigned: boolean): Promise<void> {
  return request(isAssigned ? 'PUT' : 'DELETE', `/api/sites/${siteId}/members/${membershipId}`);
}

// ---------------------------------------------------------------------
// Admin live view (Exercise 6)
// ---------------------------------------------------------------------

export type BoardState = 'in' | 'on_break' | 'out' | 'not_arrived';

/** One person on the "who is in" board. */
export type BoardEntry = {
  membership_id: string;
  full_name: string;
  state: BoardState;
  /** Time of the punch that put them in this state, or null if they have not arrived. */
  since: string | null;
};

/** A punch waiting for an admin to approve or reject it. */
export type FlaggedPunch = {
  id: string;
  type: PunchType;
  flag_reason: string | null;
  punched_at: string;
  /** When the punch reached the server. Later than punched_at for an offline punch. */
  server_time: string;
  distance_m: number | null;
  is_offline: boolean;
  face_score: number | null;
  has_selfie: boolean;
  full_name: string;
  site_name: string;
  radius_m: number;
};

export type MemberDay = {
  full_name: string;
  punches: ServerPunch[];
};

/** With a site id, only the people assigned to that site. */
export function fetchBoard(siteId: string | null = null): Promise<BoardEntry[]> {
  return request('GET', siteId ? `/api/board?site_id=${siteId}` : '/api/board');
}

export function fetchFlaggedPunches(): Promise<FlaggedPunch[]> {
  return request('GET', '/api/punches/flagged');
}

export function reviewPunch(punchId: string, status: 'accepted' | 'rejected'): Promise<void> {
  return request('PATCH', `/api/punches/${punchId}/review`, { status });
}

export function fetchMemberDay(membershipId: string): Promise<MemberDay> {
  return request('GET', `/api/members/${membershipId}/punches`);
}

/** Address of a punch's selfie. It only opens with the session cookie attached. */
export function selfieUrl(punchId: string): string {
  return `${API_URL}/api/punches/${punchId}/selfie`;
}

// ---------------------------------------------------------------------
// Shifts and reports (Exercise 7)
// ---------------------------------------------------------------------

export type Shift = {
  id: string;
  name: string;
  /** Clock times as "HH:MM". An end earlier than the start means an overnight shift. */
  start_time: string;
  end_time: string;
  grace_minutes: number;
};

export type ManagedShift = Shift & {
  assigned_count: number;
};

export type ShiftDetail = Shift & {
  members: SiteMember[];
};

/** One member's line in the monthly report. */
export type MonthlyReportRow = {
  membership_id: string;
  full_name: string;
  present_days: number;
  late_days: number;
  half_days: number;
  absent_days: number;
  leave_days: number;
  worked_minutes: number;
  overtime_minutes: number;
  /** The agency the person comes from, or null for the organisation's own employees. */
  contractor_name?: string | null;
};

export function fetchShifts(): Promise<ManagedShift[]> {
  return request('GET', '/api/shifts');
}

export function createShift(shift: Omit<Shift, 'id'>): Promise<void> {
  return request('POST', '/api/shifts', shift);
}

export function fetchShiftDetail(shiftId: string): Promise<ShiftDetail> {
  return request('GET', `/api/shifts/${shiftId}`);
}

/** Puts several members on a shift at once, from today. People already on it are left as they are. */
export function assignMembersToShift(shiftId: string, membershipIds: string[]): Promise<{ moved: number }> {
  return request('PUT', `/api/shifts/${shiftId}/members`, { membership_ids: membershipIds });
}

export function setShiftAssignment(shiftId: string, membershipId: string, isAssigned: boolean): Promise<void> {
  return request(isAssigned ? 'PUT' : 'DELETE', `/api/shifts/${shiftId}/members/${membershipId}`);
}

/** Narrows a report to the people at one site, from one contractor, or both. null means everyone. */
export type ReportFilter = { siteId: string | null; contractorId: string | null };

const NO_FILTER: ReportFilter = { siteId: null, contractorId: null };

/** month is written "YYYY-MM". */
export function fetchMonthlyReport(month: string, filter: ReportFilter = NO_FILTER): Promise<MonthlyReportRow[]> {
  return request('GET', `/api/reports/monthly?month=${month}${filterQuery(filter)}`);
}

/** The same report for any run of days, both ends included and written "YYYY-MM-DD". */
export function fetchRangeReport(from: string, to: string, filter: ReportFilter = NO_FILTER): Promise<MonthlyReportRow[]> {
  return request('GET', `/api/reports/range?from=${from}&to=${to}${filterQuery(filter)}`);
}

function filterQuery(filter: ReportFilter): string {
  const site = filter.siteId ? `&site_id=${filter.siteId}` : '';
  const contractor = filter.contractorId ? `&contractor_id=${filter.contractorId}` : '';
  return site + contractor;
}

export function refreshMonthlyReport(month: string): Promise<void> {
  return request('POST', `/api/reports/refresh?month=${month}`);
}

/** One day of the signed-in person's own week. */
export type WeekDay = {
  /** Written "YYYY-MM-DD". */
  work_date: string;
  worked_minutes: number;
};

/** The current week, Monday to Sunday: always seven days. */
export function fetchMyWeek(): Promise<WeekDay[]> {
  return request('GET', '/api/attendance/week');
}

export type DayStatus = 'present' | 'late' | 'half_day' | 'absent' | 'leave' | 'holiday' | 'week_off';

/** One closed day of the signed-in person's own attendance. */
export type MyDay = {
  /** Written "YYYY-MM-DD". */
  work_date: string;
  status: DayStatus;
  worked_minutes: number;
};

/** month is written "YYYY-MM". Days with no record yet are not in the list. */
export function fetchMyMonth(month: string): Promise<MyDay[]> {
  return request('GET', `/api/attendance/month?month=${month}`);
}

/** The shift the signed-in person is on today. Times are "HH:MM". */
export type MyShift = Pick<Shift, 'name' | 'start_time' | 'end_time'>;

export function fetchMyShift(): Promise<MyShift | null> {
  return request('GET', '/api/my-shift');
}

// ---------------------------------------------------------------------
// Leave (Exercise 8)
// ---------------------------------------------------------------------

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type LeaveRequest = {
  id: string;
  /** Dates are written "YYYY-MM-DD". */
  start_date: string;
  end_date: string;
  reason: string | null;
  status: LeaveStatus;
  created_at: string;
};

/** A request as an admin sees it, with the name of the person asking. */
export type PendingLeaveRequest = LeaveRequest & {
  full_name: string;
};

export function requestLeave(leave: { start_date: string; end_date: string; reason: string }): Promise<void> {
  return request('POST', '/api/leave', leave);
}

export function fetchMyLeave(): Promise<LeaveRequest[]> {
  return request('GET', '/api/leave/mine');
}

export function fetchPendingLeave(): Promise<PendingLeaveRequest[]> {
  return request('GET', '/api/leave/pending');
}

export function decideLeave(leaveId: string, status: 'approved' | 'rejected'): Promise<void> {
  return request('PATCH', `/api/leave/${leaveId}`, { status });
}

// ---------------------------------------------------------------------
// Face verification (Exercise 9)
// ---------------------------------------------------------------------

export type FaceEnrolment = {
  is_enrolled: boolean;
  /** When the user agreed to face verification, or null if they have not enrolled. */
  consent_at: string | null;
};

export function fetchFaceEnrolment(): Promise<FaceEnrolment> {
  return request('GET', '/api/face');
}

/** Withdraws consent: the server deletes the user's stored face data. */
export function deleteFaceEnrolment(): Promise<void> {
  return request('DELETE', '/api/face');
}

// ---------------------------------------------------------------------
// Correction requests: asking for a missed punch to be added
// ---------------------------------------------------------------------

export type CorrectionStatus = 'pending' | 'approved' | 'rejected';

export type Correction = {
  id: string;
  type: PunchType;
  /** The time the person says the punch should have been made. */
  punched_at: string;
  reason: string;
  status: CorrectionStatus;
  created_at: string;
  site_name: string;
};

/** A request as an admin sees it, with the name of the person asking. */
export type PendingCorrection = Correction & {
  full_name: string;
};

export function requestCorrection(correction: {
  site_id: string;
  type: PunchType;
  punched_at: string;
  reason: string;
}): Promise<void> {
  return request('POST', '/api/corrections', correction);
}

export function fetchMyCorrections(): Promise<Correction[]> {
  return request('GET', '/api/corrections/mine');
}

export function fetchPendingCorrections(): Promise<PendingCorrection[]> {
  return request('GET', '/api/corrections/pending');
}

export function decideCorrection(correctionId: string, status: 'approved' | 'rejected'): Promise<void> {
  return request('PATCH', `/api/corrections/${correctionId}`, { status });
}

// ---------------------------------------------------------------------
// Export keys: letting a payroll or HR system read the timesheets
// ---------------------------------------------------------------------

export type ExportKey = {
  id: string;
  name: string;
  /** The last four characters of the key, to tell keys apart. */
  key_ending: string;
  created_at: string;
  last_used_at: string | null;
};

export function fetchExportKeys(): Promise<ExportKey[]> {
  return request('GET', '/api/export-keys');
}

/** The answer includes the key itself. It is never sent again. */
export function createExportKey(name: string): Promise<ExportKey & { key: string }> {
  return request('POST', '/api/export-keys', { name });
}

export function revokeExportKey(keyId: string): Promise<void> {
  return request('DELETE', `/api/export-keys/${keyId}`);
}

// ---------------------------------------------------------------------
// Attendance rules an organisation sets for itself
// ---------------------------------------------------------------------

export type AttendanceRules = {
  /** A day is a half day when less than this share of the shift was worked (10 to 90). */
  half_day_percent: number;
  /** Extra time up to this many minutes is not overtime (0 to 120). */
  overtime_grace_minutes: number;
  /** What happens to a clock-in whose selfie does not match the enrolled face. */
  face_mismatch_action: 'flag' | 'reject';
};

export function fetchAttendanceRules(): Promise<AttendanceRules> {
  return request('GET', '/api/organisations/rules');
}

export function saveAttendanceRules(rules: AttendanceRules): Promise<AttendanceRules> {
  return request('PUT', '/api/organisations/rules', rules);
}

/** Forgets the phone a member clocks in from, so their next phone becomes theirs. */
export function resetMemberPhone(membershipId: string): Promise<void> {
  return request('POST', `/api/members/${membershipId}/reset-phone`);
}

// ---------------------------------------------------------------------
// Contractors: the outside agencies some members come from
// ---------------------------------------------------------------------

export type Contractor = {
  id: string;
  name: string;
  /** The most active people this contractor may have here. null = no limit. */
  headcount_limit: number | null;
  /** How many active members come from it now. */
  headcount: number;
};

/** One contractor with every active member, each marked as its person or not. */
export type ContractorDetail = Pick<Contractor, 'id' | 'name' | 'headcount_limit'> & {
  members: SiteMember[];
};

export function fetchContractors(): Promise<Contractor[]> {
  return request('GET', '/api/contractors');
}

export function createContractor(name: string, headcountLimit: number | null): Promise<Contractor> {
  return request('POST', '/api/contractors', { name, headcount_limit: headcountLimit });
}

export function fetchContractorDetail(contractorId: string): Promise<ContractorDetail> {
  return request('GET', `/api/contractors/${contractorId}`);
}

export function deleteContractor(contractorId: string): Promise<void> {
  return request('DELETE', `/api/contractors/${contractorId}`);
}

export function setContractorMember(contractorId: string, membershipId: string, isAssigned: boolean): Promise<void> {
  return request(isAssigned ? 'PUT' : 'DELETE', `/api/contractors/${contractorId}/members/${membershipId}`);
}
