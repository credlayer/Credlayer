import {
  assertSameOrigin,
  okResponse,
  parseIntParam,
  readJsonBody,
  requireOptionalString,
  requireString,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  operatorBackendRequest,
  requireOperatorSession,
} from "@/app/lib/console/server/operator";
import type { Campaign } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const url = new URL(request.url);
    const limit = parseIntParam(url.searchParams.get("limit"), 50, 1, 100);
    const offset = parseIntParam(url.searchParams.get("offset"), 0, 0, 100_000);
    const campaigns = await operatorBackendRequest<Campaign[]>(
      request,
      `/api/v1/campaigns?limit=${limit}&offset=${offset}`,
    );
    const session = await requireOperatorSession(request);
    return okResponse({ campaigns, operator: session.meta });
  });
}

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const name = requireString(body.name, "name", { min: 1, max: 256 });
    const description = requireOptionalString(body.description, "description", {
      max: 4000,
    });
    const campaign = await operatorBackendRequest<Campaign>(
      request,
      "/api/v1/campaigns",
      { method: "POST", body: { name, description } },
    );
    return okResponse(campaign, 201);
  });
}
