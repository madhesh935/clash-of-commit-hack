/**
 * The one way the app talks to the FinNexus backend.
 *
 * There is deliberately no mock fallback here: in live mode a request that fails
 * must look like a failure, never like a successful payment.
 */

export const LIVE = process.env.NEXT_PUBLIC_USE_LIVE_API === 'true';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000')
  .replace(/\/api\/v1\/?$/, '')
  .replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    readonly status: number, // 0 means the backend could not be reached
    message: string,
    readonly body?: unknown
  ) {
    super(message);
  }
}

let token: string | null = null;

export function setToken(value: string | null) {
  token = value;
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, 'The backend cannot be reached');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new ApiError(response.status, typeof detail === 'string' ? detail : `Request failed (${response.status})`, body);
  }
  return body as T;
}

export function webSocketUrl(sessionToken: string, afterSeq: number): string {
  const base = API_BASE_URL.replace(/^http/, 'ws');
  return `${base}/ws?token=${encodeURIComponent(sessionToken)}&after_seq=${afterSeq}`;
}
