import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { cookies } from "next/headers";
import { ConsoleError } from "./errors";
import { backendRequest, type BackendRequestOptions } from "./backend";

const COOKIE_NAME = "credlayer_operator_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

interface OperatorSessionMeta {
  prefix: string;
  ownerWallet: string;
  connectedAt: string;
}

interface OperatorSession {
  key: string;
  meta: OperatorSessionMeta;
  expiresAt: number;
}

function encryptionKey(): Buffer {
  const secret = process.env.OPERATOR_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new ConsoleError(
      "SESSION_CONFIGURATION_ERROR",
      500,
      "Set OPERATOR_SESSION_SECRET to a stable value of at least 32 characters."
    );
  }
  return createHash("sha256").update(secret).digest();
}

function encodeSession(session: OperatorSession): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(session), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
    "base64url"
  );
}

function decodeSession(value: string): OperatorSession | null {
  try {
    const data = Buffer.from(value, "base64url");
    if (data.length < 29) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      data.subarray(0, 12)
    );
    decipher.setAuthTag(data.subarray(12, 28));
    const plaintext = Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
    const session: unknown = JSON.parse(plaintext);
    if (
      typeof session !== "object" ||
      session === null ||
      !("key" in session) ||
      typeof session.key !== "string" ||
      !("expiresAt" in session) ||
      typeof session.expiresAt !== "number" ||
      !("meta" in session) ||
      typeof session.meta !== "object" ||
      session.meta === null
    ) {
      return null;
    }
    const meta = session.meta as Record<string, unknown>;
    if (
      typeof meta.prefix !== "string" ||
      typeof meta.ownerWallet !== "string" ||
      typeof meta.connectedAt !== "string" ||
      session.expiresAt <= Date.now()
    ) {
      return null;
    }
    return session as OperatorSession;
  } catch {
    return null;
  }
}

export async function readOperatorSession(): Promise<OperatorSession | null> {
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  if (!value) return null;
  return decodeSession(value);
}

export async function setOperatorSession(
  key: string,
  meta: OperatorSessionMeta
): Promise<void> {
  const value = encodeSession({
    key,
    meta,
    expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  });
  (await cookies()).set(COOKIE_NAME, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearOperatorSession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

export async function requireOperatorSession(): Promise<OperatorSession> {
  const session = await readOperatorSession();
  if (!session) {
    throw new ConsoleError(
      "OPERATOR_NOT_CONNECTED",
      401,
      "Connect an active operator API key to continue."
    );
  }
  return session;
}

export async function operatorBackendRequest<T>(
  path: string,
  options: BackendRequestOptions = {}
): Promise<T> {
  const session = await requireOperatorSession();
  const headers = new Headers(options.headers);
  headers.set("X-API-Key", session.key);
  return backendRequest<T>(path, { ...options, headers });
}
