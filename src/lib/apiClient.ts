import { auth } from './firebase';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with your verified Google account to run this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function apiPostJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}`);
  }
  return payload;
}

export async function apiUploadResume<T>(file: File): Promise<T> {
  const headers = await getAuthHeaders();
  const formData = new FormData();
  formData.append('resume', file);

  const response = await fetch('/api/resume/upload', {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Upload failed with status ${response.status}`);
  }
  return payload;
}

export async function apiDelete(url: string): Promise<void> {
  const headers = await getAuthHeaders();
  const response = await fetch(url, {
    method: 'DELETE',
    headers,
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error || `Delete failed with status ${response.status}`);
  }
}

export async function apiDownloadResume(storageKey: string, fileName: string): Promise<void> {
  const headers = await getAuthHeaders();
  const response = await fetch(`/api/resume/download/${encodeURIComponent(storageKey)}`, {
    method: 'GET',
    headers,
  });
  if (!response.ok) {
    throw new Error('Could not download stored resume file.');
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'resume';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
