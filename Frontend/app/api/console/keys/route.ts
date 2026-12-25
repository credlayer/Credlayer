import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  mapBackendFailure,
  okResponse,
  readJsonBody,
  requireSolanaAddress,
  requireString,
  runRoute,
} from "@/app/lib/console/server/http";
import { setOperatorSession } from "@/app/lib/console/server/operator";
import type { ApiKeyRecord, ApiKeyWithSecret } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const url = new URL(request.url);
    const ownerWallet = requireSolanaAddress(
      url.searchParams.get("ownerWallet"),
      "ownerWallet",
    );
    try {
      const keys = await backendRequest<ApiKeyRecord[]>(
        `/api/v1/api-keys?owner_wallet=${encodeURIComponent(ownerWallet)}`,
      );
      return okResponse(keys);
    } catch (error) {
      throw await mapBackendFailure(error);
    }
  });
}

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const ownerWallet = requireSolanaAddress(body.ownerWallet, "ownerWallet");
    const name = requireString(body.name, "name", { min: 1, max: 256 });

    let created: ApiKeyWithSecret;
    try {
      created = await backendRequest<ApiKeyWithSecret>("/api/v1/api-keys", {
        method: "POST",
        body: { ownerWallet, name },
      });
    } catch (error) {
      throw await mapBackendFailure(error);
    }

    if (typeof created.key !== "string" || !created.key.startsWith("sk_")) {
      throw new ConsoleError(
        "BACKEND_ERROR",
        502,
        "The backend did not return a usable API key secret.",
      );
    }

    await setOperatorSession(created.key, {
      prefix: created.keyPrefix,
      ownerWallet: created.ownerWallet,
      connectedAt: new Date().toISOString(),
    });

    return okResponse(created, 201);
  });
}
