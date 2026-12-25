import { backendRequest } from "@/app/lib/console/server/backend";
import {
  assertSameOrigin,
  mapBackendFailure,
  okResponse,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  clearOperatorSession,
  readOperatorSession,
} from "@/app/lib/console/server/operator";
import type { ApiKeyRecord } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const { id } = await context.params;
    const keyId = requireUuid(id, "key id");

    const session = await readOperatorSession();
    let revokedPrefix: string | null = null;
    if (session?.meta.ownerWallet) {
      try {
        const keys = await backendRequest<ApiKeyRecord[]>(
          `/api/v1/api-keys?owner_wallet=${encodeURIComponent(session.meta.ownerWallet)}`,
        );
        revokedPrefix = keys.find((key) => key.id === keyId)?.keyPrefix ?? null;
      } catch {
        // Best effort: revocation still proceeds if the key list cannot be read.
      }
    }

    try {
      await backendRequest<{ revoked: boolean; key_id: string }>(
        `/api/v1/api-keys/${keyId}`,
        { method: "DELETE" },
      );
    } catch (error) {
      throw await mapBackendFailure(error);
    }

    let disconnected = false;
    if (
      revokedPrefix &&
      session &&
      revokedPrefix === session.meta.prefix
    ) {
      await clearOperatorSession();
      disconnected = true;
    }

    return okResponse({ revoked: true, id: keyId, disconnected });
  });
}
