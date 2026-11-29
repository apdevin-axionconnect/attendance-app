import { authClient } from './auth-client';
import { API_URL } from './env';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
/** Answers a proxy or host gives when the real server is restarting or asleep. */
const SERVER_UNAVAILABLE_STATUSES = [502, 503, 504];
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Thrown when the server could not be reached at all: no connection, a
 * timeout, or a host that answers on the server's behalf while it is down.
 * The sync worker checks for it: with no connection there is no point
 * trying the next item.
 */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach the server. Check your internet connection and try again.");
  }
}

/**
 * Thrown when the server answered and said no. `status` is the HTTP status,
 * so callers can tell "try again later" (500) from "this will never be
 * accepted" (400, 403, 404) without reading the message.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }

  /** True when the session has expired or been revoked: the user must sign in again. */
  get isSignedOut(): boolean {
    return this.status === HTTP_UNAUTHORIZED;
  }

  /**
   * True when sending the same request again could never succeed.
   *
   * Three refusals are NOT permanent, because the same request will pass
   * later: 401 (after signing in again), 408 (a timeout) and 429 (asked too
   * often).
   */
  get isPermanent(): boolean {
    const isClientMistake = this.status >= 400 && this.status < 500;
    const mayPassLater = this.status === HTTP_UNAUTHORIZED || this.status === 408 || this.status === 429;
    return isClientMistake && !mayPassLater;
  }
}

// ---------------------------------------------------------------------
// "Forbidden" notices
// ---------------------------------------------------------------------

type ForbiddenListener = () => void;
const forbiddenListeners = new Set<ForbiddenListener>();

/**
 * Calls listener whenever the server refuses a request with 403. That
 * usually means the user's role changed, or they were removed from the
 * organisation, while the app was open. The membership provider listens and
 * reloads, so the screens catch up without the user restarting the app.
 * Returns a function that stops listening.
 */
export function onForbidden(listener: ForbiddenListener): () => void {
  forbiddenListeners.add(listener);
  return () => {
    forbiddenListeners.delete(listener);
  };
}

/** The session cookie to attach to a request that does not go through request(). */
export function getSessionCookie(): Promise<string> {
  return authClient.getCookie();
}

/**
 * Sends one request to our API as the signed-in user and returns the JSON
 * answer. Screens never call fetch directly; they use the named functions
 * in api.ts.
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

  // Give up on a request that hangs, so a weak connection cannot freeze a
  // screen. The timer covers reading the answer as well as waiting for it.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  let answerText: string;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      // We attach the session ourselves, so the platform must not add its own cookies.
      credentials: 'omit',
      signal: timeout.signal,
    });
    answerText = await response.text();
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }

  if (response.status === HTTP_UNAUTHORIZED) {
    await authClient.signOut();
    throw new ApiError(HTTP_UNAUTHORIZED, 'Your session has expired. Please sign in again.');
  }
  if (SERVER_UNAVAILABLE_STATUSES.includes(response.status)) {
    throw new NetworkError();
  }

  const answer = parseAnswer(answerText);
  if (!response.ok) {
    if (response.status === HTTP_FORBIDDEN) {
      forbiddenListeners.forEach((listener) => listener());
    }
    // The server writes its error messages for the user (see HttpError on the server).
    throw new ApiError(response.status, answer?.message ?? 'Something went wrong. Please try again.');
  }
  return answer as T;
}

/**
 * Turns the answer text into an object. An empty answer gives undefined.
 *
 * Our server always answers in JSON. Anything else (typically an HTML error
 * page from a hosting proxy) did not come from our server, so it is treated
 * as "can't reach the server" rather than shown to the user as gibberish.
 */
function parseAnswer(answerText: string): { message?: string } | undefined {
  if (answerText.length === 0) {
    return undefined;
  }
  try {
    return JSON.parse(answerText);
  } catch {
    throw new NetworkError();
  }
}
