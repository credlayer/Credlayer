import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  clearOperatorSession,
  readOperatorSession,
} from "@/app/lib/console/server/operator";
import {
  createSessionBackendHeaders,
  requireConsoleSession,
  sessionBackendRequest,
} from "@/app/lib/console/server/session";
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

    const consoleSession = await requireConsoleSession(request);
    const keys = await sessionBackendRequest<ApiKeyRecord[]>(
      request,
      "/api/v1/api-keys",
    );
    const key = keys.find((candidate) => candidate.id === keyId);
    if (!key) {
      throw new ConsoleError("API_KEY_NOT_FOUND", 404, "API key not found.");
    }

    await backendRequest<{ revoked: boolean; key_id: string }>(
      `/api/v1/api-keys/${keyId}`,
      {
        method: "DELETE",
        headers: createSessionBackendHeaders(
          consoleSession.token,
          consoleSession.origin,
        ),
      },
    );

    let disconnected = false;
    const operatorSession = await readOperatorSession();
    if (
      operatorSession &&
      key.keyPrefix === operatorSession.meta.prefix &&
      operatorSession.meta.ownerWallet === consoleSession.walletAddress
    ) {
      await clearOperatorSession();
      disconnected = true;
    }

    return okResponse({ revoked: true, id: keyId, disconnected });
  });
}
