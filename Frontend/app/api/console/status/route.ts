import {
  getBackendOrigin,
  probeHealth,
  probeReadiness,
} from "@/app/lib/console/server/backend";
import {
  clearOperatorSession,
  readOperatorSession,
} from "@/app/lib/console/server/operator";
import { requireConsoleSession } from "@/app/lib/console/server/session";
import { okResponse, runRoute } from "@/app/lib/console/server/http";
import type {
  BackendStatusSnapshot,
  ReadyChecks,
} from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const consoleSession = await requireConsoleSession(request);
    const [health, readiness] = await Promise.all([
      probeHealth(),
      probeReadiness(),
    ]);
    let operatorSession = await readOperatorSession();
    if (
      operatorSession &&
      operatorSession.meta.ownerWallet !== consoleSession.walletAddress
    ) {
      await clearOperatorSession();
      operatorSession = null;
    }

    const data: BackendStatusSnapshot = {
      backend: {
        reachable: health.reachable || readiness.reachable,
        ready: readiness.ready,
        readyStatus: readiness.status,
        readyHttpStatus: readiness.httpStatus,
        checks: readiness.checks as ReadyChecks | null,
        apiBaseUrl: `${getBackendOrigin()}/api/v1`,
      },
      screening: {
        configured: Boolean(operatorSession),
      },
      operator: {
        connected: Boolean(operatorSession),
        prefix: operatorSession?.meta.prefix ?? null,
        ownerWallet: operatorSession?.meta.ownerWallet ?? null,
        connectedAt: operatorSession?.meta.connectedAt ?? null,
      },
    };

    return okResponse(data);
  });
}
