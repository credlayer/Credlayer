import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireString,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import { operatorBackendRequest } from "@/app/lib/console/server/operator";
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
    const reviewer = requireString(body.reviewer, "reviewer", {
      min: 1,
      max: 256,
    });
    const rationale = requireString(body.rationale, "rationale", {
      min: 1,
      max: 4000,
    });

    const wallet = await operatorBackendRequest<CampaignWallet>(
      `/api/v1/campaigns/${campaignId}/wallets/${recordId}/review`,
      {
        method: "PATCH",
        body: { decision: body.decision, reviewer, rationale },
      },
    );
    return okResponse(wallet);
  });
}
