import "server-only";

import { ConsoleError } from "./errors";

export function getBackendOrigin(): string {
  const configured = process.env.BACKEND_URL?.trim() || "http://localhost:8000";
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new ConsoleError(
      "BACKEND_CONFIGURATION_ERROR",
      500,
      "BACKEND_URL must be a valid absolute URL."
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ConsoleError(
      "BACKEND_CONFIGURATION_ERROR",
      500,
      "BACKEND_URL must use HTTP or HTTPS."
    );
  }
  return url.toString().replace(/\/+$/, "");
}

export interface BackendRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  timeoutMs?: number;
}

async function request(
  path: string,
  options: BackendRequestOptions = {}
): Promise<Response> {
  const { timeoutMs = 15_000, body, ...init } = options;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      requestBody = typeof body === "string" ? body : JSON.stringify(body);
      if (typeof body !== "string" && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
    }
    return await fetch(new URL(path, `${getBackendOrigin()}/`), {
      ...init,
      body: requestBody,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...Object.fromEntries(headers.entries()),
      },
    });
  } catch (error) {
    if (error instanceof ConsoleError) throw error;
    const timedOut =
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError");
    throw new ConsoleError(
      timedOut ? "BACKEND_TIMEOUT" : "BACKEND_UNAVAILABLE",
      502,
      timedOut
        ? "The backend did not respond before the request timed out."
        : "The backend could not be reached."
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function parseBackendResponse<T>(response: Response): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new ConsoleError(
        "BACKEND_ERROR",
        response.status,
        `The backend returned status ${response.status}.`
      );
    }
    throw new ConsoleError(
      "BACKEND_INVALID_RESPONSE",
      502,
      "The backend returned invalid JSON."
    );
  }

  if (!response.ok) {
    const envelope =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>)
        : {};
    const detail = envelope.detail;
    throw new ConsoleError(
      response.status === 401
        ? "BACKEND_UNAUTHORIZED"
        : response.status === 429
          ? "BACKEND_RATE_LIMITED"
          : "BACKEND_ERROR",
      response.status,
      typeof detail === "string"
        ? detail
        : `The backend returned status ${response.status}.`,
      detail
    );
  }

  if (
    typeof payload === "object" &&
    payload !== null &&
    "success" in payload &&
    "data" in payload
  ) {
    const envelope = payload as {
      success: unknown;
      data: T;
      message?: unknown;
    };
    if (envelope.success !== true) {
      throw new ConsoleError(
        "BACKEND_ERROR",
        502,
        typeof envelope.message === "string"
          ? envelope.message
          : "The backend reported an unsuccessful response."
      );
    }
    return envelope.data;
  }
  return payload as T;
}

export async function backendRequest<T>(
  path: string,
  options: BackendRequestOptions = {}
): Promise<T> {
  const response = await request(path, options);
  return parseBackendResponse<T>(response);
}

export async function backendRequestText(
  path: string,
  options: BackendRequestOptions = {}
): Promise<string> {
  const response = await request(path, options);
  const text = await response.text();
  if (!response.ok) {
    throw new ConsoleError(
      response.status === 401 ? "BACKEND_UNAUTHORIZED" : "BACKEND_ERROR",
      response.status,
      text || `The backend returned status ${response.status}.`
    );
  }
  return text;
}

export async function probeHealth(): Promise<{ reachable: boolean }> {
  try {
    const response = await request("/healthz", { timeoutMs: 5_000 });
    return { reachable: response.ok };
  } catch {
    return { reachable: false };
  }
}

export async function probeReadiness(): Promise<{
  reachable: boolean;
  ready: boolean;
  status: string | null;
  httpStatus: number | null;
  checks: unknown;
}> {
  try {
    const response = await request("/readyz", { timeoutMs: 5_000 });
    const payload: unknown = await response.json();
    const record =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>)
        : {};
    return {
      reachable: true,
      ready: response.ok && record.status === "ok",
      status: typeof record.status === "string" ? record.status : null,
      httpStatus: response.status,
      checks: record.checks ?? null,
    };
  } catch {
    return {
      reachable: false,
      ready: false,
      status: null,
      httpStatus: null,
      checks: null,
    };
  }
}
