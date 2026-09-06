/**
 * Thin fetch wrapper around the PeoplePay360 backend.
 *
 * The backend wraps every success as { data, message, meta } and every
 * error as { error: { code, message, details } } (see
 * backend/app/schemas/common.py and backend/app/core/exceptions.py) - this
 * client unwraps both shapes so callers just get data or a thrown ApiError.
 */

import type { Page } from "@/types/api";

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

/**
 * The bearer token lives in sessionStorage, which is scoped to a single tab.
 *
 * localStorage is shared by every tab on the origin, so it holds exactly one
 * token: signing in as an Admin in a second tab overwrote the first tab's
 * token, and that tab silently kept rendering the old user's menus while
 * sending the new user's credentials. Logging out of either tab then cleared
 * the one shared slot and 401'd the other, which looked like the app losing
 * its data.
 *
 * sessionStorage gives each tab its own slot, so a payroll manager and an
 * admin can be signed in side by side and neither can clobber the other.
 * The trade-off is deliberate: a newly opened tab starts signed out, and
 * closing a tab ends that tab's session.
 */
export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // sessionStorage unavailable (private browsing, disabled storage) - the
    // session simply won't persist across reloads.
    return;
  }
  // Clear any token left in localStorage by a build that stored it there.
  // Without this, that stale value stays readable to every tab forever; it
  // is never read again, but it is a live credential sitting in shared
  // storage, so it should not outlive the upgrade.
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing to clean up if localStorage is unavailable.
  }
}

/**
 * One-time move of a token written by the previous localStorage-based build.
 *
 * Called once on app start. Without it, everyone signed in at upgrade time
 * would be bounced to the login screen, and their old token would linger in
 * shared storage. The first tab to run this adopts the token; later tabs find
 * localStorage already empty and simply start signed out, which is exactly
 * the per-tab behaviour from then on.
 */
export function migrateLegacyToken(): void {
  if (typeof window === "undefined") return;
  try {
    const legacy = window.localStorage.getItem(TOKEN_KEY);
    if (!legacy) return;
    window.localStorage.removeItem(TOKEN_KEY);
    if (!window.sessionStorage.getItem(TOKEN_KEY)) {
      window.sessionStorage.setItem(TOKEN_KEY, legacy);
    }
  } catch {
    // Storage unavailable - nothing to migrate.
  }
}

/**
 * Fired when the backend rejects our token mid-session - expired, revoked, or
 * minted for a user row that no longer exists (e.g. the database was re-seeded
 * while a tab kept its old token). AuthContext listens and returns to login;
 * without this the stale token would sit in storage and every subsequent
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

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { "Content-Type": "application/json" };
  if (!anonymous) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers,
      body: isFormData
        ? (body as FormData)
        : body !== undefined
        ? JSON.stringify(body)
        : undefined,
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

/**
 * The rows out of a list response, whichever shape it came in.
 *
 * Callers used to test `Array.isArray(res)` and silently render nothing when
 * a paginated endpoint handed back `{ items, total, ... }`. Routing every
 * list through this keeps a page working whether its endpoint paginates or
 * not, instead of failing quietly to an empty table.
 */
export function rowsOf<T>(res: T[] | Page<T> | null | undefined): T[] {
  if (Array.isArray(res)) return res;
  return res?.items ?? [];
}

/** Pull the filename out of a `Content-Disposition` header, if it has one. */
function filenameFrom(header: string | null): string | null {
  if (!header) return null;
  // RFC 5987 `filename*=UTF-8''...` wins over the plain form when present.
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // Malformed percent-encoding - fall through to the plain filename.
    }
  }
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? null;
}

/**
 * GET a binary endpoint with auth and return it as an object URL.
 *
 * For viewing rather than saving - opening a PDF in a tab to print it. The
 * caller owns the returned URL and must `URL.revokeObjectURL` it when done,
 * or the blob leaks for the lifetime of the document.
 */
export async function blobUrl(
  path: string,
  params?: RequestOptions["params"]
): Promise<string> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), { method: "GET", headers });
  } catch {
    throw new ApiError(
      "Could not reach the PeoplePay360 server. Is the backend running?",
      "NETWORK_ERROR",
      0
    );
  }

  if (!response.ok) {
    let message = "Request failed.";
    let code = "UNKNOWN_ERROR";
    try {
      const body = await response.json();
      message = body?.error?.message ?? message;
      code = body?.error?.code ?? code;
    } catch {
      // Non-JSON error body - keep the generic message.
    }
    if (response.status === 401) {
      setToken(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
      }
    }
    throw new ApiError(message, code, response.status);
  }

  return window.URL.createObjectURL(await response.blob());
}

/**
 * GET a binary endpoint (PDF, ZIP, CSV) and save it to the user's machine.
 *
 * Kept separate from `request()` because that one always parses the body as
 * the JSON envelope. These endpoints stream a file instead, and the download
 * still needs the bearer token - so it cannot be a plain `<a href>`; the
 * response is fetched with auth, turned into a blob, and handed to a
 * synthetic anchor click.
 *
 * `fallbackName` is used only when the server sends no Content-Disposition.
 */
export async function download(
  path: string,
  fallbackName: string,
  params?: RequestOptions["params"]
): Promise<void> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), { method: "GET", headers });
  } catch {
    throw new ApiError(
      "Could not reach the PeoplePay360 server. Is the backend running?",
      "NETWORK_ERROR",
      0
    );
  }

  if (!response.ok) {
    // An error on a file route still comes back as the JSON error envelope.
    let message = "Download failed.";
    let code = "UNKNOWN_ERROR";
    try {
      const body = await response.json();
      message = body?.error?.message ?? message;
      code = body?.error?.code ?? code;
    } catch {
      // Non-JSON error body - keep the generic message.
    }
    if (response.status === 401) {
      setToken(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
      }
    }
    throw new ApiError(message, code, response.status);
  }

  const blob = await response.blob();
  const name =
    filenameFrom(response.headers.get("Content-Disposition")) ?? fallbackName;

  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoked on the next tick: Safari aborts the save if the object URL is
  // released while the click is still being handled.
  setTimeout(() => window.URL.revokeObjectURL(url), 0);
}

export const api = {
  get: <T>(path: string, params?: RequestOptions["params"]) =>
    request<T>(path, { method: "GET", params }),
  /** GET a list endpoint and return its rows, paginated or not. */
  list: async <T>(path: string, params?: RequestOptions["params"]): Promise<T[]> =>
    rowsOf(await request<T[] | Page<T>>(path, { method: "GET", params })),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  /** Upload multipart FormData to an endpoint. */
  upload: <T>(
    path: string,
    formData: FormData,
    params?: RequestOptions["params"]
  ) => request<T>(path, { method: "POST", body: formData, params }),
  /** GET a file endpoint and save it locally. See `download` above. */
  download,
  /** GET a file endpoint as an object URL, for viewing/printing in a tab. */
  blobUrl,
};
