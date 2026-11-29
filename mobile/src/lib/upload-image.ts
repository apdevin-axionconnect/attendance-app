import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';

import { getSessionCookie, NetworkError } from './api';
import { API_URL } from './env';

/**
 * Sends a JPEG file from the phone to our API as the signed-in user.
 * Used for clock-in selfies and for face enrolment photos.
 *
 * Throws NetworkError when the server cannot be reached, or an Error with
 * the server's own message when it refuses the image.
 */
export async function uploadJpeg(method: 'PUT' | 'POST', path: string, fileUri: string): Promise<void> {
  const sessionCookie = await getSessionCookie();

  let response: Response;
  try {
    // expo/fetch is used here because it can send a file as the request body.
    response = await expoFetch(`${API_URL}${path}`, {
      method,
      headers: { Cookie: sessionCookie, 'Content-Type': 'image/jpeg' },
      body: new File(fileUri),
      credentials: 'omit',
    });
  } catch {
    throw new NetworkError();
  }

  if (!response.ok) {
    const answer = await response.json().catch(() => null);
    throw new Error(answer?.message ?? 'The photo could not be uploaded.');
  }
}
