import { request } from '../api-client';
import { uploadJpeg } from '../upload-image';
import type { PunchServer } from './punch-repository';
import { deleteSelfie, findSelfie } from './selfie-files';
import type { PunchDraft, ServerPunch } from './types';

/**
 * The server side of punches: every call here goes over the network.
 * Only the punch repository uses this file; screens never do.
 */
export class RemotePunchApi implements PunchServer {
  fetchToday(): Promise<ServerPunch[]> {
    return request('GET', '/api/punches/today');
  }

  /**
   * Safe to repeat: the server keeps the first copy of each selfie.
   * Resolves to false, without contacting the server, if the file is gone.
   */
  async uploadSelfie(clientEventId: string, selfieFileName: string): Promise<boolean> {
    const selfieUri = findSelfie(selfieFileName);
    if (!selfieUri) {
      return false;
    }
    await uploadJpeg('PUT', `/api/selfies/${clientEventId}`, selfieUri);
    return true;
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

  discardSelfie(selfieFileName: string): void {
    deleteSelfie(selfieFileName);
  }
}
