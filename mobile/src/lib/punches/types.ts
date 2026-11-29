/** The four clock events. Same values as the punch_type enum in the database. */
export type PunchType = 'in' | 'out' | 'break_start' | 'break_end';

/** The server's verdict on a punch. Same values as the punch_status enum. */
export type PunchStatus = 'accepted' | 'flagged' | 'rejected';

/** A punch as stored on the server. */
export type ServerPunch = {
  id: string;
  client_event_id: string;
  type: PunchType;
  status: PunchStatus;
  flag_reason: string | null;
  /** The time the system trusts: server time online, phone time for offline punches. */
  punched_at: string;
  is_offline: boolean;
  distance_m: number | null;
  has_selfie: boolean;
};

/** Everything the phone measures at the moment the user taps a clock button. */
export type PunchDraft = {
  /** Generated on the phone. The server uses it to store each punch only once. */
  clientEventId: string;
  siteId: string;
  type: PunchType;
  /** The phone's clock at the moment of the tap, as an ISO string. */
  deviceTime: string;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  isMock: boolean;
  /**
   * Name of the selfie file in the app's selfies folder, or null for punches
   * without one. Only the name is kept: the folder's full path can change
   * when the app is updated, and a saved full path would then point nowhere.
   */
  selfieFileName: string | null;
};

/** A punch waiting in the phone's queue to reach the server. */
export type PendingPunch = PunchDraft & {
  attempts: number;
  lastError: string | null;
  /** When sync was last tried, as an ISO string, or null if never. */
  lastAttemptAt: string | null;
  /**
   * Set when the server gave a final "no" (for example the person is no
   * longer assigned to the site). Such a punch is never sent again; it is
   * shown once so the person knows, and does not count as worked time.
   */
  refusedReason: string | null;
};

/** One row of the Today list: either a server punch or one still waiting to sync. */
export type PunchView = {
  clientEventId: string;
  type: PunchType;
  time: string;
  /** 'pending' is still on the phone; 'refused' was turned down by the server for good. */
  status: PunchStatus | 'pending' | 'refused';
  flagReason: string | null;
  /** Why the last sync attempt failed, or why the server refused the punch. */
  syncError: string | null;
};

export const PUNCH_LABELS: Record<PunchType, string> = {
  in: 'Clocked in',
  out: 'Clocked out',
  break_start: 'Break started',
  break_end: 'Break ended',
};

export const PUNCH_ACTION_LABELS: Record<PunchType, string> = {
  in: 'Clock in',
  out: 'Clock out',
  break_start: 'Start break',
  break_end: 'End break',
};
