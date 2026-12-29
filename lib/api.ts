import { auth } from '@/src/lib/firebase';

/**
 * Typed error thrown by `apiFetch` when an API route returns a non-2xx status.
 */
export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Skip attaching the Firebase Authorization header (for public endpoints like invite preview). */
  skipAuth?: boolean;
}

/**
 * Client-side fetch wrapper for Splitz API routes.
 * - Automatically attaches the current Firebase user's ID token as Bearer auth
 * - Serializes JSON request bodies
 * - Parses standard `{ error, code }` responses and throws a typed ApiError
 */
export async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const { body, headers: customHeaders, skipAuth = false, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data: unknown = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  }

  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      code?: string;
    };
    throw new ApiError(
      res.status,
      errObj.error || `Request failed with status ${res.status}`,
      errObj.code
    );
  }

  return data as T;
}
