import { LocalPunchQueue } from './local-punch-queue';
import { OfflineFirstPunchRepository, type PunchRepository } from './punch-repository';
import { RemotePunchApi } from './remote-punch-api';

/**
 * Builds the real punch repository for one signed-in user: the phone's
 * SQLite queue on one side, the server on the other.
 */
export function createPunchRepository(userId: string): PunchRepository {
  return new OfflineFirstPunchRepository(new LocalPunchQueue(userId), new RemotePunchApi());
}
