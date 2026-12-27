import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireSolanaAddress,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import { operatorBackendRequest } from "@/app/lib/console/server/operator";
import { MAX_IMPORT_WALLETS } from "@/app/lib/console/validation";
import type { ImportWalletsResult } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const { id } = await context.params;
    const campaignId = requireUuid(id, "campaign id");
    const body = await readJsonBody(request, 200_000);
    if (!Array.isArray(body.addresses)) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "addresses must be an array of Solana wallet addresses.",
      );
    }
    if (body.addresses.length === 0) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "Provide at least one wallet address.",
      );
    }
    if (body.addresses.length > MAX_IMPORT_WALLETS) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        `At most ${MAX_IMPORT_WALLETS} wallets can be imported per request.`,
      );
    }
    const addresses = body.addresses.map((entry, index) =>
      requireSolanaAddress(entry, `addresses[${index}]`),
    );

    const result = await operatorBackendRequest<ImportWalletsResult>(
      request,
      `/api/v1/campaigns/${campaignId}/wallets/import`,
      { method: "POST", body: { addresses }, timeoutMs: 30_000 },
    );
    return okResponse(result, 201);
  });
}
