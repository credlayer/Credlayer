import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError, toApiIssue } from "@/app/lib/console/server/errors";
import {
  okResponse,
  parseIntParam,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  createSessionBackendHeaders,
  requireConsoleSession,
} from "@/app/lib/console/server/session";
import type {
  ConsoleUsageResponse,
  RequestLog,
  RequestLogStats,
} from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const url = new URL(request.url);
    const session = await requireConsoleSession(request);
    const ownerWallet = session.walletAddress;
    const limit = parseIntParam(url.searchParams.get("limit"), 100, 1, 100);
    const headers = createSessionBackendHeaders(
      session.token,
      session.origin,
    );

    const [statsResult, logsResult] = await Promise.allSettled([
      backendRequest<RequestLogStats>(
        `/api/v1/request-logs/stats/${encodeURIComponent(ownerWallet)}`,
        { headers },
      ),
      backendRequest<RequestLog[]>(
        `/api/v1/developer/requests?owner_wallet=${encodeURIComponent(ownerWallet)}&limit=${limit}`,
        { headers },
      ),
    ]);

    for (const result of [statsResult, logsResult]) {
      if (
        result.status === "rejected" &&
        result.reason instanceof ConsoleError &&
        (result.reason.status === 401 || result.reason.status === 403)
      ) {
        throw result.reason;
      }
    }

    const failureToIssue = async (result: PromiseSettledResult<unknown>) => {
      if (result.status === "fulfilled") return null;
      return toApiIssue(
        result.reason instanceof ConsoleError
          ? result.reason
          : new ConsoleError("BACKEND_ERROR", 502, "The usage request failed."),
      );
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
