import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function createRateLimiter(options: {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const actorKey = req.authUser?.uid || req.ip || 'anonymous';
    const bucketKey = `${options.keyPrefix}:${actorKey}`;
    const now = Date.now();
    const existing = buckets.get(bucketKey);

    if (!existing || existing.resetAt <= now) {
      buckets.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retrySeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySeconds));
      res.status(429).json({
        error:
          options.message ||
          `Rate limit reached. Please wait ${retrySeconds} seconds before retrying.`,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

export const standardApiLimiter = createRateLimiter({
  keyPrefix: 'api',
  windowMs: 60_000,
  maxRequests: 60,
});

export const aiUsageLimiter = createRateLimiter({
  keyPrefix: 'ai',
  windowMs: 60_000,
  maxRequests: 20,
  message: 'AI usage limit reached for this minute. Please wait briefly before running another analysis.',
});
