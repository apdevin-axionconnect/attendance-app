import { File } from 'expo-file-system';
import { fetch as expoFetch } from 'expo/fetch';

import { getSessionCookie, NetworkError, request } from '../api';
import { API_URL } from '../env';
import type { PunchDraft, ServerPunch } from './types';

/**
 * The server side of punches: every call here goes over the network.
 * Only the punch repository uses this file; screens never do.
 */
export class RemotePunchApi {
  fetchToday(): Promise<ServerPunch[]> {
    return request('GET', '/api/punches/today');
  }

  /** Safe to repeat: the server keeps the first copy of each selfie. */
  async uploadSelfie(clientEventId: string, selfieUri: string): Promise<void> {
    const sessionCookie = await getSessionCookie();

    let response: Response;
    try {
      // expo/fetch is used here because it can send a file as the request body.
      response = await expoFetch(`${API_URL}/api/selfies/${clientEventId}`, {
        method: 'PUT',
        headers: { Cookie: sessionCookie, 'Content-Type': 'image/jpeg' },
        body: new File(selfieUri),
        credentials: 'omit',
      });
    } catch {
      throw new NetworkError();
    }
    if (!response.ok) {
      throw new Error('The selfie could not be uploaded.');
    }
  }

  /** Safe to repeat: the server stores each client_event_id only once. */
  submitPunch(draft: PunchDraft, isOffline: boolean): Promise<ServerPunch> {
    return request('POST', '/api/punches', {
      site_id: draft.siteId,
      type: draft.type,
      client_event_id: draft.clientEventId,
      device_time: draft.deviceTime,
      latitude: draft.latitude,
      longitude: draft.longitude,
      accuracy_m: draft.accuracyM,
      is_mock: draft.isMock,
      is_offline: isOffline,
    });
  }
}
