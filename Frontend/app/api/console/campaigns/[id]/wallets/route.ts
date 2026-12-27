import {
  okResponse,
  parseIntParam,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import { operatorBackendRequest } from "@/app/lib/console/server/operator";
import type { CampaignWallet } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return runRoute(async () => {
    const { id } = await context.params;
    const campaignId = requireUuid(id, "campaign id");
    const url = new URL(request.url);
    const limit = parseIntParam(url.searchParams.get("limit"), 1000, 1, 1000);
    const offset = parseIntParam(url.searchParams.get("offset"), 0, 0, 100_000);
    const wallets = await operatorBackendRequest<CampaignWallet[]>(
      request,
      `/api/v1/campaigns/${campaignId}/wallets?limit=${limit}&offset=${offset}`,
    );
    return okResponse(wallets);
  });
}
