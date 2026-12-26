import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError, toApiIssue } from "@/app/lib/console/server/errors";
import {
  mapBackendFailure,
  okResponse,
  parseIntParam,
  requireSolanaAddress,
  runRoute,
} from "@/app/lib/console/server/http";
import type {
  ConsoleUsageResponse,
  RequestLog,
  RequestLogStats,
} from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const url = new URL(request.url);
    const ownerWallet = requireSolanaAddress(
      url.searchParams.get("ownerWallet"),
      "ownerWallet",
    );
    const limit = parseIntParam(url.searchParams.get("limit"), 100, 1, 100);

    const [statsResult, logsResult] = await Promise.allSettled([
      backendRequest<RequestLogStats>(
        `/api/v1/request-logs/stats/${encodeURIComponent(ownerWallet)}`,
      ),
      backendRequest<RequestLog[]>(
        `/api/v1/developer/requests?owner_wallet=${encodeURIComponent(ownerWallet)}&limit=${limit}`,
      ),
    ]);

    const failureToIssue = async (result: PromiseSettledResult<unknown>) => {
      if (result.status === "fulfilled") return null;
      const mapped = await mapBackendFailure(
        result.reason instanceof ConsoleError
          ? result.reason
          : new ConsoleError("BACKEND_ERROR", 502, "The usage request failed."),
      );
      return toApiIssue(mapped);
    };

    const statsError = await failureToIssue(statsResult);
    const logsError = await failureToIssue(logsResult);

    const data: ConsoleUsageResponse = {
      ownerWallet,
      stats: statsResult.status === "fulfilled" ? statsResult.value : null,
      logs: logsResult.status === "fulfilled" ? logsResult.value : null,
      statsError,
      logsError,
    };

    return okResponse(data);
  });
}
