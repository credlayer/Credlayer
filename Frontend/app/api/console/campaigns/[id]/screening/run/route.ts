import {
  assertSameOrigin,
  okResponse,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import { operatorBackendRequest } from "@/app/lib/console/server/operator";
import type { Campaign } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const { id } = await context.params;
    const campaignId = requireUuid(id, "campaign id");
    const campaign = await operatorBackendRequest<Campaign>(
      request,
      `/api/v1/campaigns/${campaignId}/screening/run`,
      { method: "POST", timeoutMs: 60_000 },
    );
    return okResponse(campaign);
  });
}
