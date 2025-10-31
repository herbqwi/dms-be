import { rateLimiter as honoRateLimiter } from 'hono-rate-limiter';

import { RATE_LIMIT } from '../config/constants';

export const rateLimiter = (
  options: {
    windowMs?: number;
    limit?: number;
  } = {}
) => {
  return honoRateLimiter({
    windowMs: options.windowMs || RATE_LIMIT.WINDOW_MS,
    limit: options.limit || RATE_LIMIT.MAX_REQUESTS,
    standardHeaders: 'draft-6',
    keyGenerator: (c) => {
      const forwarded = c.req.header('x-forwarded-for');
      const ip = forwarded ? forwarded.split(',')[0] : c.req.header('x-real-ip');
      return ip || 'unknown';
    },
  });
};

export const strictRateLimiter = () => rateLimiter({ windowMs: 60000, limit: 10 });
