import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isPlatformOwner: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

const DEFAULT_PROJECT_ID = 'gen-lang-client-0488200827';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-ab5238c2-e4d5-4a21-bc8f-4b9350a64c9e';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;

export function getFirebaseBackendConfig(): {
  projectId: string;
  firestoreDatabaseId: string;
  configHasExplicitDatabaseId: boolean;
} {
  return {
    projectId: firebaseConfig.projectId || DEFAULT_PROJECT_ID,
    firestoreDatabaseId:
      firebaseConfig.firestoreDatabaseId?.trim() || DEFAULT_FIRESTORE_DATABASE_ID,
    configHasExplicitDatabaseId: Boolean(firebaseConfig.firestoreDatabaseId?.trim()),
  };
}

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const DEFAULT_PLATFORM_OWNERS = ['jumi@teamain.org'];

export function isPlatformOwnerEmail(email: string): boolean {
  const configured = (process.env.PLATFORM_OWNER_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const allowlist = new Set([...DEFAULT_PLATFORM_OWNERS, ...configured]);
  return Boolean(email && allowlist.has(email.trim().toLowerCase()));
}

export async function verifyFirebaseToken(idToken: string): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
    audience: firebaseConfig.projectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : '';
  const emailVerified = payload.email_verified === true;

  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Invalid authenticated user identifier.');
  }
  if (!emailVerified) {
    throw new Error('Verified email address is required.');
  }

  return {
    uid,
    email,
    emailVerified,
    isPlatformOwner: emailVerified && isPlatformOwnerEmail(email),
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token.' });
      return;
    }

    req.authUser = await verifyFirebaseToken(token);
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid authentication token.';
    res.status(401).json({ error: message });
  }
}

export function requirePlatformOwner(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser || !req.authUser.emailVerified || !req.authUser.isPlatformOwner) {
    res.status(403).json({
      error: 'Administrator authorization required. This endpoint is restricted to platform owners.',
    });
    return;
  }
  next();
}
