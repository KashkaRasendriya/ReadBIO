export class ApiError extends Error {
  readonly status: number;
  readonly data?: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

/**
 * Centralized fetch wrapper that safely handles non-JSON error responses (fixes B4),
 * automatically attaches CSRF intent header on mutations, and supports AbortSignal.
 */
export async function apiFetch<T = any>(
  url: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Dashboard-Request', '1');
  }

  let serializedBody: BodyInit | undefined;
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    serializedBody = JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    ...options,
    method,
    headers,
    body: serializedBody,
    credentials: 'same-origin',
    cache: options.cache ?? 'no-store',
  });

  const text = await res.text();
  let parsed: any = null;
  if (text.trim()) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const message =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      (res.status === 413
        ? 'The uploaded file or request is too large.'
        : res.status >= 500
        ? `Server error (${res.status}). Please try again.`
        : `Request failed (${res.status}).`);
    throw new ApiError(message, res.status, parsed);
  }

  if (parsed === null && text.trim()) {
    throw new ApiError('Unexpected non-JSON response from server.', res.status);
  }

  return parsed as T;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}
