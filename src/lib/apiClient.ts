import { auth } from './firebase';

async function getAuthHeaders(extraHeaders?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with your verified Google account to run this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...(extraHeaders || {}),
  };
}

export async function apiGetJson<T>(url: string): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(url, {
    method: 'GET',
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}`);
  }
  return payload;
}

export async function apiPostJson<T>(
  url: string,
  body: unknown,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const headers = await getAuthHeaders(extraHeaders);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`The server returned a non-JSON response (HTTP ${response.status}). Check that the latest backend is running, then retry.`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`Unexpected API response (HTTP ${response.status}). Please retry.`);
  }
  const record = payload as { error?: unknown };
  if (!response.ok || record.error) {
    throw new Error(typeof record.error === 'string' ? record.error : `Request failed with status ${response.status}`);
  }
  return payload as T;
}

export async function apiPutJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Update failed with status ${response.status}`);
  }
  return payload;
}

export async function apiExtractResume<T>(input: {
  file?: File | Blob;
  fileName: string;
  mimeType: string;
  base64Data?: string;
}): Promise<T> {
  const headers = await getAuthHeaders();

  if (input.base64Data) {
    const response = await fetch('/api/resume/extract', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: input.fileName,
        mimeType: input.mimeType,
        base64Data: input.base64Data,
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || `Resume analysis failed (${response.status}).`);
    }
    return payload;
  }

  if (!input.file) {
    throw new Error('No resume document available to analyze.');
  }

  const formData = new FormData();
  formData.append('resume', input.file, input.fileName);

  const response = await fetch('/api/resume/extract', {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || `Resume analysis failed (${response.status}).`);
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
