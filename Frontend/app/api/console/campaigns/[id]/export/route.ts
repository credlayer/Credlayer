import { NextResponse } from "next/server";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  okResponse,
  requireUuid,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  operatorBackendRequest,
  operatorBackendRequestText,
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
      const csv = await operatorBackendRequestText(
        request,
        `/api/v1/campaigns/${campaignId}/export.csv`,
      );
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
      request,
      `/api/v1/campaigns/${campaignId}/export`,
    );
    return okResponse(data);
  });
}
