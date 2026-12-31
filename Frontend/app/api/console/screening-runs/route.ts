import { okResponse, runRoute } from "@/app/lib/console/server/http";
import { sessionBackendRequest } from "@/app/lib/console/server/session";
import type { ScreeningRunPage } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const search = new URL(request.url).searchParams;
    const offset = search.get("offset") ?? "0";
    const limit = search.get("limit") ?? "20";
    const data = await sessionBackendRequest<ScreeningRunPage>(
      request,
      `/api/v1/developer/screening-runs?offset=${encodeURIComponent(offset)}&limit=${encodeURIComponent(limit)}`
    );
    return okResponse(data);
  });
}
