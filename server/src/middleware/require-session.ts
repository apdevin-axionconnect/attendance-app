import { fromNodeHeaders } from 'better-auth/node';
import type { NextFunction, Request, Response } from 'express';

import { auth } from '../auth.ts';

/**
 * Route guard: rejects the request with 401 unless it carries a valid
 * session. On success the signed-in user's id is available to the route
 * as res.locals.userId.
 */
export async function requireSession(req: Request, res: Response, next: NextFunction) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) {
    res.status(401).json({ message: 'Please sign in again.' });
    return;
  }
  res.locals.userId = session.user.id;
  next();
}
