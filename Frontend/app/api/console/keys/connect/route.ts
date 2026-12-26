import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  mapBackendFailure,
  okResponse,
  readJsonBody,
  requireSolanaAddress,
  runRoute,
} from "@/app/lib/console/server/http";
import { setOperatorSession } from "@/app/lib/console/server/operator";
import type { ApiKeyRecord } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

const API_KEY_PATTERN = /^sk_[A-Za-z0-9_-]{16,200}$/;

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    if (typeof body.key !== "string" || !API_KEY_PATTERN.test(body.key.trim())) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "Enter a valid CredLayer API key (it starts with sk_).",
      );
    }
    const key = body.key.trim();
    const ownerWallet = requireSolanaAddress(body.ownerWallet, "ownerWallet");
    const prefix = key.slice(0, 10);

    try {
      await backendRequest<unknown>("/api/v1/campaigns?limit=1", {
        headers: { "X-API-Key": key },
      });
    } catch (error) {
      const mapped =
        error instanceof ConsoleError && error.status === 401
          ? new ConsoleError(
              "OPERATOR_KEY_REJECTED",
              401,
              "The API key was rejected by the backend. Check that it is active and not expired.",
            )
          : error;
      throw await mapBackendFailure(mapped);
    }

    let keys: ApiKeyRecord[];
    try {
      keys = await backendRequest<ApiKeyRecord[]>(
        `/api/v1/api-keys?owner_wallet=${encodeURIComponent(ownerWallet)}`,
      );
    } catch (error) {
      throw await mapBackendFailure(error);
    }

    const match = keys.find(
      (candidate) => candidate.keyPrefix === prefix && candidate.isActive,
    );
    if (!match) {
      throw new ConsoleError(
        "OPERATOR_KEY_OWNER_MISMATCH",
        401,
        "No active API key with this prefix belongs to the supplied owner wallet.",
      );
    }

    await setOperatorSession(key, {
      prefix,
      ownerWallet: match.ownerWallet,
      connectedAt: new Date().toISOString(),
    });

    return okResponse({ prefix, ownerWallet: match.ownerWallet });
  });
}
