import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const STORAGE_ROOT = path.resolve(process.cwd(), '.private_storage', 'resumes');

export const ALLOWED_RESUME_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export interface StoredResumeMetadata {
  storageKey: string;
  fileName: string;
  mimeType: string;
  uploadedAt: string;
  sizeBytes: number;
}

function resolveUserDir(uid: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  const userDir = path.resolve(STORAGE_ROOT, uid);
  if (!userDir.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error('Invalid storage path boundary.');
  }
  return userDir;
}

function resolveUserFilePath(uid: string, storageKey: string): string {
  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(storageKey)) {
    throw new Error('Invalid resume storage key.');
  }
  const userDir = resolveUserDir(uid);
  const resolved = path.resolve(userDir, storageKey);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Path traversal rejected.');
  }
  return resolved;
}

export async function saveUserResume(
  uid: string,
  originalName: string,
  mimeType: string,
  buffer: Buffer,
): Promise<StoredResumeMetadata> {
  if (!ALLOWED_RESUME_MIME_TYPES.has(mimeType)) {
    throw new Error('Only PDF and DOCX resume files are supported.');
  }

  const userDir = resolveUserDir(uid);
  await fs.mkdir(userDir, { recursive: true });

  // Replace existing resume files for this user to ensure clean replacement semantics
  const existingFiles = await fs.readdir(userDir).catch(() => []);
  await Promise.all(
    existingFiles.map((file) => fs.rm(path.resolve(userDir, file), { force: true })),
  );

  const ext = mimeType === 'application/pdf' ? '.pdf' : '.docx';
  const storageKey = `${crypto.randomUUID()}${ext}`;
  const targetPath = resolveUserFilePath(uid, storageKey);

  await fs.writeFile(targetPath, buffer);

  const cleanFileName = path
    .basename(originalName || `resume${ext}`)
    .replace(/[^a-zA-Z0-9._ -]/g, '_')
    .slice(0, 200);

  return {
    storageKey,
    fileName: cleanFileName,
    mimeType,
    uploadedAt: new Date().toISOString(),
    sizeBytes: buffer.byteLength,
  };
}

export async function readUserResume(
  uid: string,
  storageKey: string,
): Promise<{ buffer: Buffer; ext: string }> {
  const targetPath = resolveUserFilePath(uid, storageKey);
  const buffer = await fs.readFile(targetPath);
  const ext = path.extname(storageKey).toLowerCase();
  return { buffer, ext };
}

export async function deleteUserResume(uid: string, storageKey: string): Promise<void> {
  const targetPath = resolveUserFilePath(uid, storageKey);
  await fs.rm(targetPath, { force: true });
}

export async function deleteAllUserStorage(uid: string): Promise<void> {
  const userDir = resolveUserDir(uid);
  await fs.rm(userDir, { recursive: true, force: true });
}
