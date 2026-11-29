import { EventEmitter } from 'node:events';

/**
 * In-process publish and subscribe for "a punch changed" events.
 *
 * Every punch is created or reviewed through this API server, so the server
 * itself knows when to tell the admin screens to refresh. There is one
 * channel per organisation, named by its id, so an admin can only ever
 * receive events from their own organisation.
 *
 * shortcut: events live in this one server process. When the API runs on
 * several servers, replace this with Postgres LISTEN/NOTIFY or Redis.
 */
const punchEvents = new EventEmitter();
// Many admin phones may listen at once; this is not a leak.
punchEvents.setMaxListeners(0);

export function publishPunchChanged(orgId: string): void {
  punchEvents.emit(orgId);
}

/** Calls listener on every change in one organisation. Returns a function that stops listening. */
export function subscribeToPunchChanges(orgId: string, listener: () => void): () => void {
  punchEvents.on(orgId, listener);
  return () => punchEvents.off(orgId, listener);
}
