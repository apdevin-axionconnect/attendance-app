import { request } from '../api';
import { uploadJpeg } from '../upload-image';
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
  uploadSelfie(clientEventId: string, selfieUri: string): Promise<void> {
    return uploadJpeg('PUT', `/api/selfies/${clientEventId}`, selfieUri);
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
