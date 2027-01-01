import "server-only";

import { cookies } from "next/headers";
import { backendRequest, type BackendRequestOptions } from "./backend";
import { ConsoleError } from "./errors";

export const BROWSER_SESSION_COOKIE = "credlayer_console_session";
const BACKEND_SESSION_COOKIE = "credlayer_session";
const BROWSER_SESSION_PATH = "/api/console";

export interface ConsoleSession {
  walletAddress: string;
  expiresAt: string;
}

export interface AuthenticatedConsoleSession extends ConsoleSession {
  token: string;
  origin: string;
}

function isSessionToken(value: string | undefined): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(value);
}

function browserOrigin(request: Request): string {
  const requestOrigin = new URL(request.url).origin;
  const supplied = request.headers.get("origin");
  if (!supplied) return requestOrigin;

  let origin: string;
  try {
    origin = new URL(supplied).origin;
  } catch {
    throw new ConsoleError(
      "INVALID_ORIGIN",
      403,
      "The request origin is invalid."
    );
  }
  if (origin !== requestOrigin) {
    throw new ConsoleError(
      "CROSS_ORIGIN_REQUEST",
      403,
      "Cross-origin requests are not allowed."
    );
  }
  return origin;
}

export async function readBrowserSessionToken(): Promise<string | null> {
  const value = (await cookies()).get(BROWSER_SESSION_COOKIE)?.value;
  return isSessionToken(value) ? value : null;
}

function sessionHeaders(
  token: string,
  origin: string,
  supplied?: HeadersInit
): Headers {
  const headers = new Headers(supplied);
  headers.set("Cookie", `${BACKEND_SESSION_COOKIE}=${token}`);
  headers.set("Origin", origin);
  return headers;
}

export async function requireConsoleSession(
  request: Request
): Promise<AuthenticatedConsoleSession> {
  const token = await readBrowserSessionToken();
  if (!token) {
    throw new ConsoleError(
      "SESSION_REQUIRED",
      401,
      "A wallet session is required."
    );
  }

  const origin = browserOrigin(request);
  const session = await backendRequest<ConsoleSession>("/api/v1/auth/me", {
    headers: sessionHeaders(token, origin),
  });
  return { ...session, token, origin };
}

export async function sessionBackendRequest<T>(
  request: Request,
  path: string,
  options: BackendRequestOptions = {}
): Promise<T> {
  const session = await requireConsoleSession(request);
  return backendRequest<T>(path, {
    ...options,
    headers: sessionHeaders(session.token, session.origin, options.headers),
  });
}

export function setBrowserSessionCookie(
  response: Response,
  token: string,
  expiresAt: string
): void {
  const expiry = new Date(expiresAt);
  const maxAge = Math.min(
    24 * 60 * 60,
    Math.floor((expiry.getTime() - Date.now()) / 1000)
  );
  if (!Number.isFinite(expiry.getTime()) || maxAge <= 0) {
    throw new ConsoleError(
      "BACKEND_INVALID_RESPONSE",
      502,
      "The backend returned an invalid session expiry."
    );
  }

  response.headers.append(
    "Set-Cookie",
    `${BROWSER_SESSION_COOKIE}=${token}; Path=${BROWSER_SESSION_PATH}; Max-Age=${maxAge}; Expires=${expiry.toUTCString()}; HttpOnly; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`
  );
}

export function clearBrowserSessionCookie(response: Response): void {
  response.headers.append(
    "Set-Cookie",
    `${BROWSER_SESSION_COOKIE}=; Path=${BROWSER_SESSION_PATH}; Max-Age=0; HttpOnly; SameSite=Strict${process.env.NODE_ENV === "production" ? "; Secure" : ""}`
  );
}

export function getBrowserOrigin(request: Request): string {
  return browserOrigin(request);
}

export function createSessionBackendHeaders(
  token: string,
  origin: string,
  supplied?: HeadersInit
): Headers {
  return sessionHeaders(token, origin, supplied);
}
