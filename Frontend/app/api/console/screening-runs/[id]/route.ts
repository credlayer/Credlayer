import {
  assertSameOrigin,
  okResponse,
  runRoute,
} from "@/app/lib/console/server/http";
import { sessionBackendRequest } from "@/app/lib/console/server/session";
import type { ScreeningRun } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  return runRoute(async () => {
    const { id } = await context.params;
    const run = await sessionBackendRequest<ScreeningRun>(
      request,
      `/api/v1/developer/screening-runs/${encodeURIComponent(id)}`
    );
    return okResponse(run);
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const { id } = await context.params;
    const result = await sessionBackendRequest<{ deleted: boolean }>(
      request,
      `/api/v1/developer/screening-runs/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    return okResponse(result);
  });
}
