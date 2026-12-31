import Link from "next/link";
import type { BackendStatusSnapshot } from "../../lib/console/types";

interface ReadinessSummary {
  message: string;
  healthy: boolean;
}

export function summarizeBackendReadiness(
  status: BackendStatusSnapshot | undefined,
  failed = false,
): ReadinessSummary {
  if (!status) {
    return {
      message: failed
        ? "Backend status is unavailable; screening readiness cannot be confirmed."
        : "Checking backend and screening readiness…",
      healthy: false,
    };
  }

  if (!status.backend.reachable) {
    return {
      message:
        "API gateway unavailable — screening requests cannot reach the backend.",
      healthy: false,
    };
  }

  const checks = status.backend.checks;
  if (!checks) {
    return {
      message:
        "Screening readiness is unknown — required source checks have not been reported.",
      healthy: false,
    };
  }

  const database = checks.database ?? "unknown";
  if (database !== "ok") {
    return {
      message: `Database ${database} — screening results and campaign records may not be saved.`,
      healthy: false,
    };
  }

  const solana = checks.solana_data_source ?? "unknown";
  if (solana === "attestation_only") {
    return {
      message:
        "Solana transaction source unavailable — screening has attestation evidence only, without transaction history.",
      healthy: false,
    };
  }
  if (solana !== "configured") {
    return {
      message: `Solana data source ${solana} — transaction evidence cannot be collected for screening.`,
      healthy: false,
    };
  }

  const screeningAuth = checks.screening_auth;
  if (screeningAuth !== undefined && screeningAuth !== "configured") {
    return {
      message: `Screening authentication ${screeningAuth} — screening requests may be rejected.`,
      healthy: false,
    };
  }

  const redis = checks.redis ?? "unknown";
  if (redis === "unavailable") {
    return {
      message:
        "Redis cache unavailable — screening can continue, but cached signals may be slower.",
      healthy: false,
    };
  }
  if (redis === "unknown") {
    return {
      message:
        "Redis cache status is unknown — screening readiness has not been fully confirmed.",
      healthy: false,
    };
  }
  if (redis !== "ok" && redis !== "disabled" && redis !== "not_configured") {
    return {
      message: `Redis cache ${redis} — screening may be slower while cached signals are unavailable.`,
      healthy: false,
    };
  }

  if (!status.backend.ready) {
    return {
      message:
        "Backend readiness is degraded — screening availability is uncertain; check the reported sources.",
      healthy: false,
    };
  }

  return { message: "All systems ready", healthy: true };
}

export function BackendReadinessSummary({
  status,
  failed = false,
}: {
  status: BackendStatusSnapshot | undefined;
  failed?: boolean;
}) {
  const summary = summarizeBackendReadiness(status, failed);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-4 py-3"
      role="status"
      aria-live="polite"
    >
      <p className="text-xs font-medium">{summary.message}</p>
      {summary.healthy && (
        <Link
          href="/developers/dashboard"
          className="shrink-0 text-xs font-semibold text-primary underline-offset-4 hover:underline"
        >
          View details
        </Link>
      )}
    </div>
  );
}
