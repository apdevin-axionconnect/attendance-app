import { Router } from 'express';

import { pool } from '../db/pool.ts';
import { HttpError } from '../http/http-error.ts';
import { readRequiredChoice, readRequiredText } from '../http/read-body.ts';
import { requireSession } from '../middleware/require-session.ts';

const PLATFORMS = ['android', 'ios'] as const;
const MAX_TOKEN_LENGTH = 200;

/** Every Expo push token has this shape: ExponentPushToken[...]. */
const TOKEN_PREFIX = 'ExponentPushToken[';
const TOKEN_SUFFIX = ']';

/** A person signs in on a handful of phones at most. Older tokens beyond this are dropped. */
const MAX_TOKENS_PER_USER = 5;

export const pushRouter = Router();

/**
 * PUT /api/push-token saves this phone's push token for the signed-in user.
 * Called after every sign-in.
 *
 * A phone has one token. If someone else was signed in on this phone
 * before, the token moves to the new user, so the previous user's
 * notifications stop arriving here. Moving another user's row is something
 * row-level security rightly forbids to users, so the server does it with
 * its own role after checking the session.
 */
pushRouter.put('/push-token', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const token = readPushToken(req.body);
  const platform = readRequiredChoice(req.body, 'platform', PLATFORMS);

  await pool.query(
    `INSERT INTO push_tokens (user_id, token, platform)
     VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
    [userId, token, platform],
  );

  // Keep only the user's most recent tokens, so the list cannot grow without limit.
  await pool.query(
    `DELETE FROM push_tokens
      WHERE user_id = $1
        AND id NOT IN (SELECT id FROM push_tokens WHERE user_id = $1
                        ORDER BY updated_at DESC LIMIT $2)`,
    [userId, MAX_TOKENS_PER_USER],
  );

  res.json({ message: 'Push token saved.' });
});

/**
 * DELETE /api/push-token removes this phone's token. Called just before
 * sign-out, so a signed-out phone receives no more notifications.
 */
pushRouter.delete('/push-token', requireSession, async (req, res) => {
  const userId: string = res.locals.userId;
  const token = readPushToken(req.body);

  await pool.query('DELETE FROM push_tokens WHERE token = $1 AND user_id = $2', [token, userId]);
  res.json({ message: 'Push token removed.' });
});

/** Reads the token and checks it has the shape of a real Expo push token. */
function readPushToken(body: unknown): string {
  const token = readRequiredText(body, 'token', MAX_TOKEN_LENGTH);
  if (!token.startsWith(TOKEN_PREFIX) || !token.endsWith(TOKEN_SUFFIX)) {
    throw new HttpError(400, 'That is not a valid push token.');
  }
  return token;
}
