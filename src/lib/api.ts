/**
 * Thin fetch wrapper around the PeoplePay360 backend.
 *
 * The backend wraps every success as { data, message, meta } and every
 * error as { error: { code, message, details } } (see
 * backend/app/schemas/common.py and backend/app/core/exceptions.py) - this
 * client unwraps both shapes so callers just get data or a thrown ApiError.
 */

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export class ApiError extends Error {
  code: string;
  status: number;
  details: unknown;

  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface Envelope<T> {
  data: T;
  message?: string | null;
  meta?: Record<string, unknown> | null;
}

const TOKEN_KEY = "peoplepay360.token";

/** Read the current bearer token. Safe to call during SSR (returns null). */
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // localStorage unavailable (private browsing, disabled storage) - the
    // session simply won't persist across reloads.
  }
}

/**
 * Fired when the backend rejects our token mid-session - expired, revoked, or
 * minted for a user row that no longer exists (e.g. the database was re-seeded
 * while a tab kept its old token). AuthContext listens and returns to login;
 * without this the stale token would sit in localStorage and every subsequent
 * request would keep failing on an otherwise broken-looking page.
 */
export const AUTH_EXPIRED_EVENT = "peoplepay360:auth-expired";

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  params?: Record<string, string | number | boolean | undefined | null>;
  /** Skip attaching the Authorization header (login only). */
  anonymous?: boolean;
};

function buildUrl(path: string, params?: RequestOptions["params"]): string {
  const url = new URL(
    path.startsWith("http") ? path : `${API_BASE_URL}${path}`
  );
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, params, anonymous } = options;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!anonymous) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      "Could not reach the PeoplePay360 server. Is the backend running?",
      "NETWORK_ERROR",
      0
    );
  }

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const error = json?.error ?? {};

    // A 401 on an authenticated call means the token we hold is no good.
    // Drop it and let the app return to login rather than leaving the user on
    // a broken page that re-fails every request. `anonymous` calls are exempt:
    // a failed login is a credentials error, not an expired session.
    if (response.status === 401 && !anonymous) {
      setToken(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
      }
    }

    throw new ApiError(
      error.message ?? "Request failed.",
      error.code ?? "UNKNOWN_ERROR",
      response.status,
      error.details
    );
  }

  return (json as Envelope<T>).data;
}

export const api = {
  get: <T>(path: string, params?: RequestOptions["params"]) =>
    request<T>(path, { method: "GET", params }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
