import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

interface FirebaseAppletConfig {
  projectId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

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

  return { uid, email, emailVerified };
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
