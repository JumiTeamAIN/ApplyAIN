import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import type { ResumeStorageProvider } from '../types/applyain';

const MAX_RESUME_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
// 500 KB base64 (~375 KB raw) per chunk keeps well within Firestore's 1 MB document limit & rules (<750 KB)
const CHUNK_CHAR_SIZE = 500_000;

export interface StoredResumeMetadata {
  storageKey: string;
  storageProvider: ResumeStorageProvider;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  base64Data?: string;
}

function inferMimeType(file: File): string {
  if (ALLOWED_MIME_TYPES.has(file.type)) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return file.type || '';
}

export async function validateResumeFileClient(file: File): Promise<{
  buffer: ArrayBuffer;
  mimeType: string;
  sizeBytes: number;
}> {
  const mimeType = inferMimeType(file);
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error('Only PDF (.pdf) and Word (.docx) resume files are supported.');
  }
  if (file.size < 64) {
    throw new Error('The selected resume file appears empty or corrupted.');
  }
  if (file.size > MAX_RESUME_BYTES) {
    throw new Error('Resume file exceeds the 8 MB limit.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (mimeType === 'application/pdf') {
    const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
    if (header !== '%PDF-') {
      throw new Error('File contents do not match a valid PDF document.');
    }
  } else {
    const isZip =
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      (bytes[2] === 0x03 || bytes[2] === 0x05) &&
      (bytes[3] === 0x04 || bytes[3] === 0x06);
    if (!isZip) {
      throw new Error('File contents do not match a valid DOCX archive.');
    }
  }

  return { buffer, mimeType, sizeBytes: file.size };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deleteFirestoreResumeBlobs(uid: string): Promise<void> {
  const path = `users/${uid}/resumeBlobs`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'resumeBlobs'), where('ownerId', '==', uid), limit(50)),
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deletePersistedResume(
  uid: string,
  storageKey: string,
  provider?: ResumeStorageProvider,
): Promise<void> {
  if (!storageKey) return;

  if (provider === 'firebase_storage') {
    try {
      const storageRef = ref(storage, `users/${uid}/resumes/${storageKey}`);
      await deleteObject(storageRef);
    } catch {
      // Ignore if object was already removed
    }
  }

  await deleteFirestoreResumeBlobs(uid);
}

export async function persistResumeDocument(
  uid: string,
  file: File,
  previous?: { storageKey?: string; storageProvider?: ResumeStorageProvider },
): Promise<StoredResumeMetadata> {
  const { buffer, mimeType, sizeBytes } = await validateResumeFileClient(file);
  const safeBaseName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'resume';
  const ext = mimeType === 'application/pdf' ? '.pdf' : '.docx';
  const storageKey = `resume_${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`;
  const uploadedAt = new Date().toISOString();
  const base64Data = arrayBufferToBase64(buffer);

  // Clean up prior persisted resume before replacing
  if (previous?.storageKey) {
    await deletePersistedResume(uid, previous.storageKey, previous.storageProvider);
  }

  // Primary persistent cloud backend: Firebase Storage
  try {
    const storageRef = ref(storage, `users/${uid}/resumes/${storageKey}`);
    await uploadBytes(storageRef, new Uint8Array(buffer), {
      contentType: mimeType,
      customMetadata: {
        ownerId: uid,
        originalName: safeBaseName,
      },
    });
    return {
      storageKey,
      storageProvider: 'firebase_storage',
      fileName: file.name.slice(0, 255),
      mimeType,
      sizeBytes,
      uploadedAt,
      base64Data,
    };
  } catch {
    // Fallback when Storage bucket isn't provisioned yet in Firebase Console:
    // Persist chunked binary safely in owner-isolated Firestore `resumeBlobs` subcollection
    await deleteFirestoreResumeBlobs(uid);
    const chunks: string[] = [];
    for (let offset = 0; offset < base64Data.length; offset += CHUNK_CHAR_SIZE) {
      chunks.push(base64Data.slice(offset, offset + CHUNK_CHAR_SIZE));
    }

    const totalChunks = Math.max(1, chunks.length);
    const batch = writeBatch(db);
    chunks.forEach((chunk, index) => {
      const blobId = `${storageKey.replace(/[^a-zA-Z0-9_-]/g, '_')}_c${index}`;
      batch.set(doc(db, 'users', uid, 'resumeBlobs', blobId), {
        ownerId: uid,
        storageKey,
        fileName: file.name.slice(0, 255),
        mimeType,
        sizeBytes,
        chunkIndex: index,
        totalChunks,
        dataBase64: chunk,
        createdAt: serverTimestamp(),
      });
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}/resumeBlobs`);
    }

    return {
      storageKey,
      storageProvider: 'firestore_blob',
      fileName: file.name.slice(0, 255),
      mimeType,
      sizeBytes,
      uploadedAt,
      base64Data,
    };
  }
}

export async function loadPersistedResumeBase64(
  uid: string,
  storageKey: string,
  provider?: ResumeStorageProvider,
): Promise<{ base64Data: string; mimeType: string; fileName: string }> {
  if (!storageKey) {
    throw new Error('No stored resume key was found.');
  }

  if (provider === 'firebase_storage') {
    const storageRef = ref(storage, `users/${uid}/resumes/${storageKey}`);
    const bytes = await getBytes(storageRef, MAX_RESUME_BYTES + 1024);
    const base64Data = arrayBufferToBase64(bytes);
    const extPdf = storageKey.toLowerCase().endsWith('.pdf');
    return {
      base64Data,
      mimeType: extPdf
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileName: storageKey,
    };
  }

  // Load from owner-isolated Firestore resumeBlobs
  const snap = await getDocs(
    query(
      collection(db, 'users', uid, 'resumeBlobs'),
      where('ownerId', '==', uid),
      limit(35),
    ),
  );
  const matching = snap.docs
    .map((d) => d.data() as {
      storageKey: string;
      chunkIndex: number;
      dataBase64: string;
      mimeType: string;
      fileName: string;
    })
    .filter((item) => item.storageKey === storageKey)
    .sort((a, b) => a.chunkIndex - b.chunkIndex);

  if (matching.length === 0) {
    throw new Error('Stored resume file could not be retrieved from cloud storage.');
  }

  return {
    base64Data: matching.map((m) => m.dataBase64).join(''),
    mimeType: matching[0].mimeType,
    fileName: matching[0].fileName,
  };
}

export async function downloadPersistedResume(
  uid: string,
  storageKey: string,
  fileName: string,
  mimeType: string,
  provider?: ResumeStorageProvider,
): Promise<void> {
  const loaded = await loadPersistedResumeBase64(uid, storageKey, provider);
  const bytes = base64ToUint8Array(loaded.base64Data);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: mimeType || loaded.mimeType || 'application/octet-stream',
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || loaded.fileName || 'resume';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
