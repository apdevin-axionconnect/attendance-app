import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';

import { ApiError, getSessionCookie, NetworkError } from './api-client';
import { API_URL } from './env';

/** A selfie is about 50 KB, so even a slow connection finishes well inside this. */
const UPLOAD_TIMEOUT_MS = 30_000;

/**
 * Sends a JPEG file from the phone to our API as the signed-in user.
 * Used for clock-in selfies and for face enrolment photos.
 *
 * Throws NetworkError when the server cannot be reached or the upload
 * stalls, and ApiError with the server's own message when it refuses the
 * image.
 */
export async function uploadJpeg(method: 'PUT' | 'POST', path: string, fileUri: string): Promise<void> {
  const sessionCookie = await getSessionCookie();

  // Without a time limit, one stalled upload would hold up every punch behind it.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), UPLOAD_TIMEOUT_MS);

  let response: Response;
  try {
    // expo/fetch is used here because it can send a file as the request body.
    response = await expoFetch(`${API_URL}${path}`, {
      method,
      headers: { Cookie: sessionCookie, 'Content-Type': 'image/jpeg' },
      body: new File(fileUri),
      credentials: 'omit',
      signal: timeout.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const answer = await response.json().catch(() => null);
    throw new ApiError(response.status, answer?.message ?? 'The photo could not be uploaded.');
  }
}
