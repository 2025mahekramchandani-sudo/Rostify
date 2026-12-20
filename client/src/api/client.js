const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

function queryString(params) {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

/**
 * Single fetch wrapper. Sessions travel in an httpOnly cookie; every request
 * opts in to credentials so the browser sends it. 401 responses broadcast an
 * event that the auth provider listens to for session expiry.
 */
export async function request(path, { method = 'GET', body, params, signal } = {}) {
  const url = `${BASE}${path}${queryString(params)}`;
  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      signal,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (networkError) {
    if (networkError.name === 'AbortError') throw networkError;
    const error = new Error('Cannot reach the API server. Check that it is running and try again.');
    error.status = 0;
    throw error;
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : await response.text();

  if (!response.ok) {
    const message =
      (payload && typeof payload === 'object' && payload.error) ||
      (typeof payload === 'string' && payload) ||
      `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = payload;
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new CustomEvent('rostify:unauthorized'));
    }
    throw error;
  }
  return payload;
}

export const api = {
  get: (path, params, signal) => request(path, { params, signal }),
  post: (path, body = {}) => request(path, { method: 'POST', body }),
  put: (path, body = {}) => request(path, { method: 'PUT', body }),
  patch: (path, body = {}) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),
};

/** Download a CSV export as a blob and trigger a browser save. */
export async function downloadExport(type, params, fallbackName) {
  const url = `${BASE}/reports/export${queryString({ type, ...params })}`;
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    let message = `Export failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match ? match[1] : fallbackName;
  const link = document.createElement('a');
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
