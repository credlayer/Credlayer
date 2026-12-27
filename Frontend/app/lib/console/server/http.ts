import { NextResponse } from "next/server";
import { isSolanaAddress } from "../validation";
import { ConsoleError } from "./errors";

export function okResponse<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(
    { success: true, data, timestamp: new Date().toISOString() },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function runRoute(
  action: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    return await action();
  } catch (error) {
    const issue =
      error instanceof ConsoleError
        ? error
        : new ConsoleError(
            "INTERNAL_ERROR",
            500,
            "The request could not be completed."
          );
    if (!(error instanceof ConsoleError)) {
      console.error("Console API route failed", error);
    }
    return NextResponse.json(
      {
        success: false,
        error: {
          code: issue.code,
          message: issue.message,
          details: issue.details ?? null,
          statusCode: issue.status,
        },
        timestamp: new Date().toISOString(),
      },
      { status: issue.status, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) {
    throw new ConsoleError(
      "ORIGIN_REQUIRED",
      403,
      "A same-origin request is required."
    );
  }
  let suppliedOrigin: string;
  try {
    suppliedOrigin = new URL(origin).origin;
  } catch {
    throw new ConsoleError(
      "INVALID_ORIGIN",
      403,
      "The request origin is invalid."
    );
  }
  if (suppliedOrigin !== new URL(request.url).origin) {
    throw new ConsoleError(
      "CROSS_ORIGIN_REQUEST",
      403,
      "Cross-origin requests are not allowed."
    );
  }
}

export async function readJsonBody(
  request: Request,
  maximumBytes = 64_000
): Promise<Record<string, unknown>> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    throw new ConsoleError(
      "REQUEST_TOO_LARGE",
      413,
      "Request body is too large."
    );
  }

  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maximumBytes) {
    throw new ConsoleError(
      "REQUEST_TOO_LARGE",
      413,
      "Request body is too large."
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new ConsoleError(
      "INVALID_JSON",
      400,
      "Request body must be valid JSON."
    );
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ConsoleError(
      "VALIDATION_ERROR",
      400,
      "Request body must be a JSON object."
    );
  }
  return body as Record<string, unknown>;
}

export function requireString(
  value: unknown,
  name: string,
  options: { min?: number; max?: number } = {}
): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  const minimum = options.min ?? 1;
  const maximum = options.max ?? 1000;
  if (trimmed.length < minimum || trimmed.length > maximum) {
    throw new ConsoleError(
      "VALIDATION_ERROR",
      400,
      `${name} must contain between ${minimum} and ${maximum} characters.`
    );
  }
  return trimmed;
}

export function requireOptionalString(
  value: unknown,
  name: string,
  options: { max?: number } = {}
): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return requireString(value, name, { min: 0, max: options.max ?? 1000 });
}

export function requireSolanaAddress(value: unknown, name: string): string {
  if (!isSolanaAddress(value)) {
    throw new ConsoleError(
      "VALIDATION_ERROR",
      400,
      `${name} must be a valid Solana address.`
    );
  }
  return value;
}

export function requireUuid(value: unknown, name: string): string {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  ) {
    throw new ConsoleError(
      "VALIDATION_ERROR",
      400,
      `${name} must be a valid UUID.`
    );
  }
  return value;
}

export function parseIntParam(
  value: string | null,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new ConsoleError(
      "VALIDATION_ERROR",
      400,
      `Query value must be an integer from ${minimum} to ${maximum}.`
    );
  }
  return parsed;
}

export async function mapBackendFailure(error: unknown): Promise<ConsoleError> {
  if (error instanceof ConsoleError) {
    return error;
  }
  return new ConsoleError(
    "BACKEND_ERROR",
    502,
    "The backend request failed unexpectedly."
  );
}
