import { NextResponse } from "next/server";
import { backendRequestText } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  mapBackendFailure,
  okResponse,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  operatorBackendRequest,
  requireOperatorSession,
} from "@/app/lib/console/server/operator";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return runRoute(async () => {
    const { id } = await context.params;
    const campaignId = requireUuid(id, "campaign id");
    const format = new URL(request.url).searchParams.get("format") ?? "json";

    if (format === "csv") {
      const session = await requireOperatorSession();
      let csv: string;
      try {
        csv = await backendRequestText(
          `/api/v1/campaigns/${campaignId}/export.csv`,
          { headers: { "X-API-Key": session.key } },
        );
      } catch (error) {
        throw await mapBackendFailure(error);
      }
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="campaign-${campaignId}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format !== "json") {
      throw new ConsoleError(
        "VALIDATION_ERROR",
        400,
        "format must be csv or json.",
      );
    }

    const data = await operatorBackendRequest<Record<string, unknown>>(
      `/api/v1/campaigns/${campaignId}/export`,
    );
    return okResponse(data);
  });
}
