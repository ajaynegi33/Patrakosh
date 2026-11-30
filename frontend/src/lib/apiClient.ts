const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080"
).replace(/\/+$/, "");

const SESSION_STORAGE_KEY = "patrakosh_session_v1";
const UNAUTHORIZED_EVENT = "patrakosh:unauthorized";

export interface HealthStatusResponse {
  status: "ok" | "degraded";
  service?: string;
  database: "connected" | "disconnected";
}

export class ApiRequestError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "ApiRequestError";
    this.statusCode = statusCode;
  }
}

export function readStoredBearerToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { accessToken?: string; expiresAt?: string };
    if (!parsed.accessToken) return null;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

interface ApiRequestOptions extends Omit<RequestInit, "headers"> {
  bearerToken?: string | null;
  skipAuth?: boolean;
  headers?: Record<string, string>;
}

/**
 * Typed fetch wrapper targeting the separate Go API origin using Authorization: Bearer tokens.
 */
export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  const { bearerToken, skipAuth = false, headers, ...rest } = options;
  const requestHeaders: Record<string, string> = {
    Accept: "application/json",
    ...headers,
  };

  if (rest.body && !(rest.body instanceof FormData) && !requestHeaders["Content-Type"]) {
    requestHeaders["Content-Type"] = "application/json";
  }

  let sentAuthToken = false;
  if (!skipAuth) {
    const token = bearerToken ?? readStoredBearerToken();
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`;
      sentAuthToken = true;
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
  });

  if (!response.ok) {
    if (response.status === 401 && sentAuthToken && typeof window !== "undefined") {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }

    let errorMessage = `Request failed with status ${response.status}`;
    try {
      const errorPayload = (await response.json()) as { error?: string };
      if (errorPayload.error) {
        errorMessage = errorPayload.error;
      }
    } catch {
      // Non-JSON error body; keep status message.
    }
    throw new ApiRequestError(errorMessage, response.status);
  }

  if (response.status === 204) {
    return undefined as TResponse;
  }

  return (await response.json()) as TResponse;
}

export function fetchBackendHealth(signal?: AbortSignal): Promise<HealthStatusResponse> {
  return apiRequest<HealthStatusResponse>("/healthz", {
    method: "GET",
    cache: "no-store",
    skipAuth: true,
    signal,
  });
}

export { SESSION_STORAGE_KEY, UNAUTHORIZED_EVENT };
