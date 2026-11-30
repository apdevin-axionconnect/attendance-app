import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, expect, test } from '@jest/globals';
import WebSocket from 'ws';

import { app } from '../../src/app.ts';
import { attachLiveUpdates } from '../../src/realtime/live-updates.ts';
import {
  as,
  cleanUpTestData,
  createOrganisation,
  createSite,
  describeWithDatabase,
  FAR_FROM_SITE,
  joinOrganisation,
  punchWithSelfie,
  signUp,
  type TestUser,
} from './test-client.ts';

const HTTP_UNAUTHORIZED = 401;
/** Long enough for a message that is coming to arrive; a message that is not coming never will. */
const SETTLE_MS = 500;

type Listener = {
  /** Resolves to 'open', or to the HTTP status the server refused the connection with. */
  connected: Promise<'open' | number>;
  /** Settles with the close code when the connection ends. */
  closed: Promise<number>;
  /** Every message received so far. */
  messages: string[];
  close: () => void;
};

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Exercise 6: live updates over a WebSocket. The point of these tests is
 * who is allowed to listen, and that an organisation only ever hears about
 * its own punches.
 */
describeWithDatabase('live updates', () => {
  let server: Server;
  let closeLiveUpdates: () => void;
  let liveUrl: string;
  let admin: TestUser;
  let staff: TestUser;
  let otherAdmin: TestUser;
  let siteId: string;
  const openListeners: Listener[] = [];

  /** Opens a live-updates connection as the given user, the way the phone does. */
  function listenAs(user: TestUser | null): Listener {
    const socket = new WebSocket(liveUrl, { headers: { Cookie: user?.cookie ?? '' } });
    const messages: string[] = [];
    socket.on('message', (data) => messages.push(String(data)));

    const connected = new Promise<'open' | number>((resolve) => {
      socket.on('open', () => resolve('open'));
      socket.on('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
      socket.on('error', () => {}); // a refused connection also raises an error; the status above is what matters
    });

    /** Settles with the close code when the connection ends. */
    const closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));

    const listener = { connected, closed, messages, close: () => socket.terminate() };
    openListeners.push(listener);
    return listener;
  }

  beforeAll(async () => {
    // A real listening server on a free port, because a WebSocket needs one.
    server = app.listen(0);
    closeLiveUpdates = attachLiveUpdates(server);
    liveUrl = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/api/live`;

    admin = await signUp('Asha Admin');
    staff = await signUp('Sam Staff');
    otherAdmin = await signUp('Olive Outsider');
    const organisation = await createOrganisation(admin, 'Live Test Co');
    const staffMembership = await joinOrganisation(staff, organisation.invite_code);
    await createOrganisation(otherAdmin, 'Other Company');
    siteId = await createSite(admin, [staffMembership.id]);
  });

  afterAll(async () => {
    openListeners.forEach((listener) => listener.close());
    await new Promise((resolve) => server.close(resolve));
    await cleanUpTestData();
  });

  test('someone who is not signed in cannot listen', async () => {
    expect(await listenAs(null).connected).toBe(HTTP_UNAUTHORIZED);
  });

  test('staff cannot listen', async () => {
    expect(await listenAs(staff).connected).toBe(HTTP_UNAUTHORIZED);
  });

  test("an admin hears about a punch in their own organisation; another organisation's admin hears nothing", async () => {
    const ownAdmin = listenAs(admin);
    const outsider = listenAs(otherAdmin);
    expect(await ownAdmin.connected).toBe('open');
    expect(await outsider.connected).toBe('open');

    const punch = await punchWithSelfie(staff, siteId);
    await wait(SETTLE_MS);

    expect(punch.status).toBe(201);
    expect(ownAdmin.messages).toEqual(['{"type":"punches_changed"}']);
    expect(outsider.messages).toEqual([]);
  });

  test('reviewing a flagged punch is announced too, again only to its own organisation', async () => {
    const ownAdmin = listenAs(admin);
    const outsider = listenAs(otherAdmin);
    await Promise.all([ownAdmin.connected, outsider.connected]);
    const flagged = await punchWithSelfie(staff, siteId, { position: FAR_FROM_SITE });
    await wait(SETTLE_MS);
    const messagesBeforeReview = ownAdmin.messages.length;

    const review = await as(admin).patch(`/api/punches/${flagged.body.id}/review`, { status: 'accepted' });
    await wait(SETTLE_MS);

    expect(review.status).toBe(200);
    expect(ownAdmin.messages.length).toBe(messagesBeforeReview + 1);
    expect(outsider.messages).toEqual([]);
  });

  test('the message carries no data, only a signal to reload', async () => {
    const ownAdmin = listenAs(admin);
    await ownAdmin.connected;

    await punchWithSelfie(staff, siteId, { type: 'out' });
    await wait(SETTLE_MS);

    expect(JSON.parse(ownAdmin.messages[0])).toEqual({ type: 'punches_changed' });
  });

  test('when the server shuts down, open connections are closed, so the server can finish stopping', async () => {
    const ownAdmin = listenAs(admin);
    await ownAdmin.connected;

    closeLiveUpdates();

    // 1001 is "the server is going away": the phone treats it as a reason to reconnect.
    expect(await ownAdmin.closed).toBe(1001);
    // afterAll then waits for server.close; with a connection still open it would never return.
  });
});
