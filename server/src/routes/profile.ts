import { Router } from 'express';

import { withUserContext } from '../db/pool.ts';
import { requireSession } from '../middleware/require-session.ts';

export const profileRouter = Router();

/** GET /api/me returns the signed-in user's own profile row. */
profileRouter.get('/me', requireSession, async (_req, res) => {
  const userId: string = res.locals.userId;

  const profile = await withUserContext(userId, async (client) => {
    const result = await client.query(
      'SELECT id, full_name, phone, created_at FROM profiles WHERE id = $1',
      [userId],
    );
    return result.rows[0];
  });

  if (!profile) {
    res.status(404).json({ message: 'Profile not found.' });
    return;
  }
  res.json(profile);
});
