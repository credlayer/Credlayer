import { NextResponse } from "next/server";
import {
  getBackendOrigin,
  probeHealth,
  probeReadiness,
} from "@/app/lib/console/server/backend";
import { readOperatorSession } from "@/app/lib/console/server/operator";
import type {
  BackendStatusSnapshot,
  ReadyChecks,
} from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const [health, readiness, session] = await Promise.all([
    probeHealth(),
    probeReadiness(),
    readOperatorSession(),
  ]);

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
      configured: Boolean(process.env.SCREENING_API_KEY?.trim()),
    },
    operator: {
      connected: Boolean(session),
      prefix: session?.meta.prefix ?? null,
      ownerWallet: session?.meta.ownerWallet ?? null,
      connectedAt: session?.meta.connectedAt ?? null,
    },
  };

  return NextResponse.json({ success: true, data });
}
