import { pool } from '../db/pool.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo accepts at most 100 notifications in one request. */
const MAX_MESSAGES_PER_REQUEST = 100;
/** Expo's error code for a token whose app was uninstalled or logged out. */
const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

export type PushMessage = {
  title: string;
  body: string;
  /** The app screen to open when the notification is tapped, such as "/leave". */
  screen: string;
};

type ExpoTicket = { status: 'ok' } | { status: 'error'; details?: { error?: string } };

/**
 * Sends a push notification to every phone of the given users (Exercise 8).
 *
 * The exercise sheet does this in a Supabase Edge Function with the service
 * role. Here it is a function inside our own server, which plays the same
 * part: it reads the tokens with the server's database role (users can only
 * ever see their own tokens), calls the Expo Push API, and deletes any token
 * Expo reports as no longer valid.
 *
 * It never throws: a failed notification must not undo the leave request or
 * approval that triggered it.
 *
 * shortcut: only the immediate "ticket" from Expo is checked. Add a check of
 * delivery receipts (a second API call minutes later) if notifications are
 * reported missing in the pilot.
 */
export async function sendPush(userIds: string[], message: PushMessage): Promise<void> {
  if (userIds.length === 0) {
    return;
  }

  try {
    const result = await pool.query<{ token: string }>(
      'SELECT token FROM push_tokens WHERE user_id = ANY($1::uuid[])',
      [userIds],
    );
    const tokens = result.rows.map((row) => row.token);

    for (let start = 0; start < tokens.length; start += MAX_MESSAGES_PER_REQUEST) {
      // Each batch stands alone: one batch Expo refuses must not stop the rest.
      try {
        await sendBatch(tokens.slice(start, start + MAX_MESSAGES_PER_REQUEST), message);
      } catch (error) {
        console.error('A batch of push notifications failed:', error);
      }
    }
  } catch (error) {
    console.error('Push notification failed:', error);
  }
}

async function sendBatch(tokens: string[], message: PushMessage): Promise<void> {
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(
      tokens.map((token) => ({
        to: token,
        title: message.title,
        body: message.body,
        data: { screen: message.screen },
        sound: 'default',
        channelId: 'default',
      })),
    ),
  });
  if (!response.ok) {
    throw new Error(`Expo Push API answered ${response.status}`);
  }

  // Expo answers with one ticket per token, in the same order.
  const answer = (await response.json()) as { data: ExpoTicket[] };
  const deadTokens = tokens.filter((_token, index) => {
    const ticket = answer.data[index];
    return ticket?.status === 'error' && ticket.details?.error === DEVICE_NOT_REGISTERED;
  });

  if (deadTokens.length > 0) {
    await pool.query('DELETE FROM push_tokens WHERE token = ANY($1::text[])', [deadTokens]);
  }
}
