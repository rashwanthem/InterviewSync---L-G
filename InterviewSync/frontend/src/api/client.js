const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export function getStoredToken() {
  return localStorage.getItem('interviewsync_token') || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem('interviewsync_token', token);
  } else {
    localStorage.removeItem('interviewsync_token');
  }
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok || payload.success === false) {
    const details = Array.isArray(payload?.error?.details) ? payload.error.details : [];
    const detailMessage = details
      .map((item) => item?.message)
      .filter(Boolean)
      .join(' • ');
    const message =
      detailMessage || payload?.error?.message || `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.error?.code;
    error.details = details;
    throw error;
  }

  return payload.data;
}
