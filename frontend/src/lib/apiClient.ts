const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080"
).replace(/\/+$/, "");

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

interface ApiRequestOptions extends Omit<RequestInit, "headers"> {
  bearerToken?: string;
  headers?: Record<string, string>;
}

/**
 * Typed fetch wrapper targeting the separate Go API origin using Authorization: Bearer tokens.
 */
export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  const { bearerToken, headers, ...rest } = options;
  const requestHeaders: Record<string, string> = {
    Accept: "application/json",
    ...headers,
  };

  if (rest.body && !(rest.body instanceof FormData) && !requestHeaders["Content-Type"]) {
    requestHeaders["Content-Type"] = "application/json";
  }

  if (bearerToken) {
    requestHeaders.Authorization = `Bearer ${bearerToken}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
  });

  if (!response.ok) {
    const fallbackMessage = `Request failed with status ${response.status}`;
    let errorMessage = fallbackMessage;
    try {
      const errorPayload = (await response.json()) as { error?: string };
      if (errorPayload.error) {
        errorMessage = errorPayload.error;
      }
    } catch {
      // Non-JSON error body; keep fallback status message.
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
    signal,
  });
}
