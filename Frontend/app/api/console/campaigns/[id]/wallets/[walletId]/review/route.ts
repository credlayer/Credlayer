import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import { sessionBackendRequest } from "@/app/lib/console/server/session";
import { REVIEW_DECISIONS } from "@/app/lib/console/validation";
import type { CampaignWallet } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

const ALLOWED_DECISIONS = new Set(REVIEW_DECISIONS.map((item) => item.value));

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; walletId: string }> },
) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const { id, walletId } = await context.params;
    const campaignId = requireUuid(id, "campaign id");
    const recordId = requireUuid(walletId, "wallet id");
    const body = await readJsonBody(request);

    if (
      typeof body.decision !== "string" ||
      !ALLOWED_DECISIONS.has(body.decision as never)
    ) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "decision must be approve, flag, exclude_pending_review, or unknown.",
      );
    }
    if (typeof body.rationale !== "string") {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "rationale must be a string.",
      );
    }
    const rationale = body.rationale.trim();
    if (rationale.length < 1 || rationale.length > 4000) {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "rationale must contain between 1 and 4000 characters.",
      );
    }

    const wallet = await sessionBackendRequest<CampaignWallet>(
      request,
      `/api/v1/campaigns/${campaignId}/wallets/${recordId}/review`,
      {
        method: "PATCH",
        body: { decision: body.decision, rationale },
      },
    );
    return okResponse(wallet);
  });
}
