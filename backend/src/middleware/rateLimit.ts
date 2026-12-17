import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { Request } from 'express';

/**
 * Prevents brute-forcing answers (Rulebook Section 10.2(9)).
 * Keys by authenticated teamId when available, falling back to normalized IP.
 */
export const submissionRateLimiter = rateLimit({
  windowMs: 30 * 1000, // 30 seconds
  max: 8, // max 8 submissions per 30s per team
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) =>
    req.user?.role === 'TEAM' ? req.user.teamId : ipKeyGenerator(req.ip ?? ''),
  message: {
    error: 'Too many submissions in a short time. Please wait a few seconds before trying again.',
  },
});

export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    return username ? `${ipKeyGenerator(req.ip ?? '')}:${username}` : ipKeyGenerator(req.ip ?? '');
  },
  message: {
    error: 'Too many login attempts. Please wait a minute.',
  },
});
