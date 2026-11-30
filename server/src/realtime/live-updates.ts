import type { Server } from 'node:http';

import { fromNodeHeaders } from 'better-auth/node';
import { WebSocketServer } from 'ws';

import { auth } from '../auth.ts';
import { requireManager } from '../db/memberships.ts';
import { withUserContext } from '../db/pool.ts';
import { subscribeToPunchChanges } from './punch-events.ts';

const LIVE_PATH = '/api/live';
const PUNCHES_CHANGED_MESSAGE = JSON.stringify({ type: 'punches_changed' });
/** A regular ping keeps the connection open through mobile networks and reveals dead ones. */
const PING_EVERY_MS = 30_000;
const MAX_INCOMING_MESSAGE_BYTES = 1024;

/** The WebSocket close code that tells a client the server is shutting down. */
const GOING_AWAY = 1001;

/**
 * Live updates for the admin board (Exercise 6), over a WebSocket.
 *
 * An admin's phone opens one connection to /api/live. Whenever a punch in
 * THEIR organisation is created or reviewed, the server sends a tiny
 * "punches_changed" message and the phone reloads its lists.
 *
 * The message carries no data on purpose. The phone always fetches the
 * real rows through the normal API, where the usual permission checks
 * apply, and a phone that missed messages while offline simply refetches
 * when it reconnects.
 *
 * Returns a function that closes every open connection, for when the
 * server is shutting down. These connections stay open for hours, so
 * without it the server could never finish stopping.
 */
export function attachLiveUpdates(server: Server): () => void {
  // The phone never needs to send anything, so large incoming messages are refused.
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: MAX_INCOMING_MESSAGE_BYTES });

  server.on('upgrade', async (request, socket, head) => {
    // A client may drop the connection while we are still checking who it
    // is. Without a listener, that error would crash the whole server.
    socket.on('error', () => socket.destroy());

    if (request.url !== LIVE_PATH) {
      socket.destroy();
      return;
    }

    // Who is connecting? Same session check as every HTTP route, and only
    // admins and managers may listen.
    const orgId = await findManagedOrganisation(fromNodeHeaders(request.headers));
    if (!orgId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (connection) => {
      // Subscribed to this one organisation's channel, never to another's.
      const unsubscribe = subscribeToPunchChanges(orgId, () => connection.send(PUNCHES_CHANGED_MESSAGE));
      const pingTimer = setInterval(() => connection.ping(), PING_EVERY_MS);

      connection.on('close', () => {
        unsubscribe();
        clearInterval(pingTimer);
      });
      connection.on('error', () => connection.terminate());
    });
  });

  return function closeLiveUpdates() {
    for (const connection of webSocketServer.clients) {
      // 1001 is the standard "the server is going away" code. The phone reconnects by itself.
      connection.close(GOING_AWAY, 'Server restarting');
    }
  };
}

/** The organisation the caller manages, or null if they are not a signed-in admin or manager. */
async function findManagedOrganisation(headers: Headers): Promise<string | null> {
  try {
    const session = await auth.api.getSession({ headers });
    if (!session) {
      return null;
    }
    const userId = session.user.id;
    const membership = await withUserContext(userId, (client) => requireManager(client, userId));
    return membership.org_id;
  } catch {
    return null;
  }
}
