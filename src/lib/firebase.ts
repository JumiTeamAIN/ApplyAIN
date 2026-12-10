import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const EXPECTED_PROJECT_ID = 'gen-lang-client-0488200827';
const NAMED_FIRESTORE_DATABASE_ID = 'ai-studio-ab5238c2-e4d5-4a21-bc8f-4b9350a64c9e';

export const FIREBASE_PROJECT_ID =
  (firebaseConfig.projectId || '').trim() || EXPECTED_PROJECT_ID;
export const FIRESTORE_DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim() ||
  NAMED_FIRESTORE_DATABASE_ID;

const app = initializeApp(firebaseConfig);
// Always bind explicitly to the provisioned Enterprise named database; never fall back to "(default)"
export const db = getFirestore(app, FIRESTORE_DATABASE_ID);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();

export function getFirestoreDiagnostics(): {
  projectId: string;
  databaseId: string;
  configHasExplicitDatabaseId: boolean;
} {
  return {
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIRESTORE_DATABASE_ID,
    configHasExplicitDatabaseId: Boolean(
      (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim(),
    ),
  };
}

// Startup diagnostic reporting without credentials or user PII
console.info('[ApplyAIN Firebase] Startup configuration', getFirestoreDiagnostics());

// Dedicated read-only Gmail provider (strictly in-memory token cache, never persisted to browser storage)
const gmailProvider = new GoogleAuthProvider();
gmailProvider.addScope('https://www.googleapis.com/auth/gmail.readonly');
gmailProvider.setCustomParameters({ prompt: 'consent select_account' });

let cachedGmailAccessToken: string | null = null;

onAuthStateChanged(auth, (currentUser) => {
  if (!currentUser) {
    cachedGmailAccessToken = null;
  }
});

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
}

export async function connectGmailReadonly(): Promise<{
  email: string;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, gmailProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      'Gmail read-only authorization did not return an access token. Please grant read permission and retry.',
    );
  }
  cachedGmailAccessToken = credential.accessToken;
  return {
    email: result.user.email || '',
    accessToken: credential.accessToken,
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function redactUserPath(path: string | null): string | null {
  if (!path) return null;
  return path.replace(/^users\/[^/]+/, 'users/[redacted]');
}

export function sanitizeFirestoreErrorForUser(error: unknown): string {
  let rawMessage = error instanceof Error ? error.message : String(error || '');
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  // Unwrap legacy serialized JSON if encountered
  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string };
      if (parsed.error) rawMessage = parsed.error;
    } catch {
      // Ignore parse failure
    }
  }

  const combined = `${rawCode} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('the client is offline') ||
    combined.includes('unavailable') ||
    combined.includes('not-found') ||
    combined.includes('does not exist') ||
    combined.includes('network')
  ) {
    return 'Unable to connect to your workspace database right now. Your saved data is safe — please check your connection and try again.';
  }

  if (combined.includes('permission-denied') || combined.includes('insufficient permissions')) {
    return 'Unable to access your workspace records with the current session. Please sign out and sign back in with your verified Google account, then retry.';
  }

  if (combined.includes('resource-exhausted') || combined.includes('quota exceeded')) {
    return 'The workspace database has temporarily reached its daily usage limit. Please try again later.';
  }

  return 'Unable to load or save workspace data right now. Please retry in a moment.';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errorCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : 'unknown';

  // Log only non-PII operational diagnostics (no userId, email, or auth tokens)
  console.error(
    '[ApplyAIN Firestore Error]',
    JSON.stringify({
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
      operationType,
      path: redactUserPath(path),
      errorCode,
    }),
  );

  throw new Error(sanitizeFirestoreErrorForUser(error));
}

export async function testConnection(): Promise<{ ok: boolean; reason?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error || '');
    const rawCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const lower = `${rawCode} ${rawMsg}`.toLowerCase();

    // PERMISSION_DENIED on /test/connection proves the named Firestore database is reachable and rules are active
    if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
      return { ok: true };
    }

    console.warn('[ApplyAIN Firestore Connection Check]', {
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
      code: rawCode || 'connection_error',
    });
    return { ok: false, reason: sanitizeFirestoreErrorForUser(error) };
  }
}

void testConnection();
