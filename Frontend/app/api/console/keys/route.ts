import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireString,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  createSessionBackendHeaders,
  requireConsoleSession,
  sessionBackendRequest,
} from "@/app/lib/console/server/session";
import type { ApiKeyRecord, ApiKeyWithSecret } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const keys = await sessionBackendRequest<ApiKeyRecord[]>(
      request,
      "/api/v1/api-keys",
    );
    return okResponse(keys);
  });
}

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const session = await requireConsoleSession(request);
    const name = requireString(body.name, "name", { min: 1, max: 256 });
    let permissions: Record<string, unknown> | undefined;
    if (body.permissions !== undefined) {
      if (
        typeof body.permissions !== "object" ||
        body.permissions === null ||
        Array.isArray(body.permissions)
      ) {
        throw new ConsoleError(
          "VALIDATION_ERROR",
          400,
          "permissions must be an object.",
        );
      }
      permissions = body.permissions as Record<string, unknown>;
    }

    const created = await backendRequest<ApiKeyWithSecret>(
      "/api/v1/api-keys",
      {
        method: "POST",
        body: { name, permissions },
        headers: createSessionBackendHeaders(session.token, session.origin),
      },
    );

    if (typeof created.key !== "string" || !created.key.startsWith("sk_")) {
      throw new ConsoleError(
        "BACKEND_ERROR",
        502,
        "The backend did not return a usable API key secret.",
      );
    }
    if (created.ownerWallet !== session.walletAddress) {
      throw new ConsoleError(
        "BACKEND_INVALID_RESPONSE",
        502,
        "The backend returned an API key for a different wallet.",
      );
    }

    return okResponse(created, 201);
  });
}
