import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';

const ONE_MINUTE_MS = 60 * 1000;
const ONE_HOUR_MS = 60 * ONE_MINUTE_MS;

type Limit = {
  /** How many requests one user may make ... */
  max: number;
  /** ... within this many milliseconds. */
  windowMs: number;
  /** What the user is told when they go over. */
  message: string;
};

/**
 * Builds a limiter that counts requests PER SIGNED-IN USER, not per network
 * address. It must be placed after requireSession, which is what puts the
 * user's id in res.locals.
 *
 * Counting per user matters on mobile: a whole office can share one public
 * address, and one person must not be able to use up everyone's allowance.
 *
 * shortcut: counts are kept in this server's memory. With several servers,
 * give express-rate-limit a shared store (Redis) so the limit is global.
 */
function limitPerUser(limit: Limit) {
  return rateLimit({
    windowMs: limit.windowMs,
    limit: limit.max,
    keyGenerator: (_req: Request, res: Response) => String(res.locals.userId),
    message: { message: limit.message },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
}

/** Ordinary use of the app is far below this; it only stops a runaway script. */
export const generalLimit = limitPerUser({
  max: 240,
  windowMs: ONE_MINUTE_MS,
  message: 'Too many requests. Please wait a minute and try again.',
});

/** Stops someone guessing invite codes by trying thousands of them. */
export const joinLimit = limitPerUser({
  max: 10,
  windowMs: 10 * ONE_MINUTE_MS,
  message: 'Too many attempts. Please wait ten minutes before trying another code.',
});

/** A real person creates one or two organisations, ever. */
export const createOrganisationLimit = limitPerUser({
  max: 5,
  windowMs: 24 * ONE_HOUR_MS,
  message: 'You have created several organisations today. Please try again tomorrow.',
});

/** Each stored selfie costs database space, so uploads are capped well above honest use. */
export const selfieUploadLimit = limitPerUser({
  max: 40,
  windowMs: ONE_HOUR_MS,
  message: 'Too many photos uploaded. Please try again later.',
});

/** Enrolment runs the face model, which is the most expensive thing the system does. */
export const faceEnrolLimit = limitPerUser({
  max: 5,
  windowMs: ONE_HOUR_MS,
  message: 'Too many enrolment attempts. Please try again in an hour.',
});

/** A report refresh recalculates up to a month for the whole organisation. */
export const reportRefreshLimit = limitPerUser({
  max: 6,
  windowMs: ONE_HOUR_MS,
  message: 'The report was refreshed several times already. Please try again later.',
});

/** Each leave request notifies every manager, so it must not become a way to spam them. */
export const leaveRequestLimit = limitPerUser({
  max: 10,
  windowMs: ONE_HOUR_MS,
  message: 'Too many leave requests. Please try again later.',
});

/** A payroll system needs a handful of calls a day. Counted per export key. */
export const exportApiLimit = limitPerUser({
  max: 60,
  windowMs: ONE_MINUTE_MS,
  message: 'Too many export requests. Please wait a minute and try again.',
});

/** Missed punches are occasional. Counted apart from leave, so one does not use up the other. */
export const correctionRequestLimit = limitPerUser({
  max: 10,
  windowMs: ONE_HOUR_MS,
  message: 'Too many correction requests. Please try again in an hour.',
});
