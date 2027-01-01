import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  runRoute,
} from "@/app/lib/console/server/http";
import { setOperatorSession } from "@/app/lib/console/server/operator";
import {
  createSessionBackendHeaders,
  requireConsoleSession,
} from "@/app/lib/console/server/session";
import { findOwnedActiveApiKey } from "@/app/lib/console/key-ownership";
import type { ApiKeyRecord } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

const API_KEY_PATTERN = /^sk_[A-Za-z0-9_-]{16,200}$/;

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const consoleSession = await requireConsoleSession(request);
    if (
      typeof body.key !== "string" ||
      !API_KEY_PATTERN.test(body.key.trim())
    ) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "Enter a valid CredLayer API key (it starts with sk_)."
      );
    }
    const key = body.key.trim();
    const prefix = key.slice(0, 10);

    try {
      await backendRequest<unknown>("/api/v1/campaigns?limit=1", {
        headers: { "X-API-Key": key },
      });
    } catch (error) {
      if (error instanceof ConsoleError && error.status === 401) {
        throw new ConsoleError(
          "INTEGRATION_KEY_REJECTED",
          400,
          "The integration API key was rejected. Check that it is active and not expired."
        );
      }
      throw error;
    }

    const keys = await backendRequest<ApiKeyRecord[]>("/api/v1/api-keys", {
      headers: createSessionBackendHeaders(
        consoleSession.token,
        consoleSession.origin
      ),
    });
    const match = findOwnedActiveApiKey(
      keys,
      prefix,
      consoleSession.walletAddress
    );
    if (!match) {
      throw new ConsoleError(
        "INTEGRATION_KEY_OWNER_MISMATCH",
        403,
        "No active API key with this prefix belongs to the signed-in wallet."
      );
    }

    await setOperatorSession(key, {
      prefix,
      ownerWallet: consoleSession.walletAddress,
      connectedAt: new Date().toISOString(),
    });

    return okResponse({
      prefix,
      ownerWallet: consoleSession.walletAddress,
    });
  });
}
