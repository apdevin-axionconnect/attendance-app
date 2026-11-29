import { authClient } from './auth-client';
import { API_URL } from './env';
import type { PunchType, ServerPunch } from './punches/types';
import type { MemberRole, MemberStatus } from './roles';

const HTTP_UNAUTHORIZED = 401;
const REQUEST_TIMEOUT_MS = 15_000;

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
};

/**
 * Thrown when the server could not be reached at all. The sync worker
 * checks for it: with no connection there is no point trying the next item.
 */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach the server. Check your internet connection and try again.");
  }
}

/** The session cookie to attach to a request that does not go through request(). */
export function getSessionCookie(): Promise<string> {
  return authClient.getCookie();
}

/**
 * Sends one request to our API as the signed-in user and returns the JSON
 * answer. Screens never call fetch directly; they use the named functions
 * at the bottom of this file.
 *
 * If the server says the session is no longer valid (expired or revoked),
 * we sign out locally, and the route guard in app/_layout.tsx sends the
 * user back to the sign-in screen.
 */
export async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
): Promise<T> {
  const sessionCookie = await authClient.getCookie();

  // Give up on a request that hangs, so a weak connection cannot freeze a screen.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      // We attach the session ourselves, so the platform must not add its own cookies.
      credentials: 'omit',
      signal: timeout.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }

  if (response.status === HTTP_UNAUTHORIZED) {
    await authClient.signOut();
    throw new Error('Your session has expired. Please sign in again.');
  }

  const answer = await response.json();
  if (!response.ok) {
    // The server writes its error messages for the user (see HttpError on the server).
    throw new Error(answer.message ?? 'Something went wrong. Please try again.');
  }
  return answer;
}

export function fetchMyProfile(): Promise<Profile> {
  return request('GET', '/api/me');
}

/** Resolves to null when the user has not created or joined an organisation yet. */
export function fetchMyMembership(): Promise<Membership | null> {
  return request('GET', '/api/membership');
}

export function createOrganisation(name: string): Promise<void> {
  return request('POST', '/api/organisations', { name });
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

export function fetchBoard(): Promise<BoardEntry[]> {
  return request('GET', '/api/board');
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

export function setShiftAssignment(shiftId: string, membershipId: string, isAssigned: boolean): Promise<void> {
  return request(isAssigned ? 'PUT' : 'DELETE', `/api/shifts/${shiftId}/members/${membershipId}`);
}

/** month is written "YYYY-MM". */
export function fetchMonthlyReport(month: string): Promise<MonthlyReportRow[]> {
  return request('GET', `/api/reports/monthly?month=${month}`);
}

export function refreshMonthlyReport(month: string): Promise<void> {
  return request('POST', `/api/reports/refresh?month=${month}`);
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
