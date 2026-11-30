import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY = 'attendance.device-id';

/** Kept in memory after the first read, so later punches do not wait on storage. */
let rememberedId: string | null = null;

/**
 * An id for this installed copy of the app, made up the first time it is
 * needed and kept in the phone's secure storage. The server uses it to
 * notice a punch coming from a phone that is not the person's own.
 *
 * It is not the phone's serial number or anything else that identifies the
 * hardware; it is a random value that means nothing outside this app.
 *
 * Returns null if storage cannot be used. A punch is then sent without an
 * id, which the server accepts: a punch must never fail because of this.
 *
 * shortcut: on Android the id is lost when the app is reinstalled, so the
 * first punch after a reinstall is flagged "different phone" until an admin
 * resets it. Upgrade to a hardware-backed id if that causes too many flags.
 */
export async function getDeviceId(): Promise<string | null> {
  if (rememberedId) {
    return rememberedId;
  }
  try {
    let id = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!id) {
      id = Crypto.randomUUID();
      await SecureStore.setItemAsync(STORAGE_KEY, id);
    }
    rememberedId = id;
    return id;
  } catch {
    return null;
  }
}
