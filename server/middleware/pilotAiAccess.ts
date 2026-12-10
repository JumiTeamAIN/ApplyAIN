import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';

export function hasPilotAiAccess(user: {uid:string;emailVerified:boolean}|undefined, configured = process.env.APPLYAIN_PILOT_UIDS || ''): boolean {
  if (!user?.emailVerified || !user.uid) return false;
  const approved = configured.split(',').map(s=>s.trim()).filter(Boolean);
  return approved.includes(user.uid);
}

// Must run after Firebase token verification and before any billable operation.
// No owner, email, scheduler secret, demo-mode, or client-supplied bypass.
export function requirePilotAiAccess(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!hasPilotAiAccess(req.authUser)) {
    res.status(403).json({error:'AI features are restricted to approved pilot accounts.',code:'PILOT_AI_ACCESS_DENIED'});
    return;
  }
  next();
}
