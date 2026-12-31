import {
  sourceStateLabel,
  sourceStateTone,
} from "../../lib/console/format";
import type { BackendStatusSnapshot, ScreeningRun, Tone } from "../../lib/console/types";
import { Panel, TonePill } from "./ui";

interface StatusItem {
  label: string;
  value: string;
  tone: Tone;
  detail: string;
}

function buildItems(
  status: BackendStatusSnapshot | undefined,
  latestRun: ScreeningRun | null,
): StatusItem[] {
  if (!status) {
    return [
      {
        label: "API gateway",
        value: "checking",
        tone: "neutral",
        detail: "Probing the CredLayer backend status endpoints.",
      },
    ];
  }
  const checks = status.backend.checks;
  const database = checks?.database ?? "unknown";
  const solana = checks?.solana_data_source ?? "unknown";
  const screeningAuth = checks?.screening_auth ?? "unknown";
  const redis = checks?.redis ?? "unknown";
  const attestations = latestRun?.response.sources?.attestations;

  return [
    {
      label: "API gateway",
      value: status.backend.reachable ? "online" : "unreachable",
      tone: !status.backend.reachable
        ? "danger"
        : status.backend.ready
          ? "primary"
          : "warning",
      detail: status.backend.reachable
        ? `Readiness ${
            status.backend.readyStatus ?? "unknown"
          } (HTTP ${status.backend.readyHttpStatus ?? "—"})`
        : "The backend did not answer /healthz or /readyz.",
    },
    {
      label: "Database",
      value: database,
      tone:
        database === "ok"
          ? "primary"
          : database === "unknown"
            ? "neutral"
            : "danger",
      detail:
        database === "ok"
          ? "Campaigns, API keys, request logs, and screening history are readable."
          : "Campaigns, API keys, request logs, and screening history are unavailable until this recovers.",
    },
    {
      label: "Solana data source",
      value: solana,
      tone:
        solana === "configured"
          ? "primary"
          : solana === "unknown"
            ? "neutral"
            : "warning",
      detail:
        solana === "configured"
          ? "The backend has an RPC endpoint for transaction history."
          : "Transaction history cannot be collected without an RPC endpoint.",
    },
    {
      label: "API-key authentication",
      value: screeningAuth,
      tone:
        screeningAuth === "configured"
          ? "primary"
          : screeningAuth === "unknown"
            ? "neutral"
            : "warning",
      detail:
        screeningAuth === "configured"
          ? "The backend can authenticate owner-scoped integration API keys."
          : screeningAuth === "unknown"
            ? "API-key authentication readiness was not reported by the backend."
            : "The backend cannot authenticate integration API-key requests.",
    },
    {
      label: "Redis cache",
      value: redis,
      tone:
        redis === "ok"
          ? "primary"
          : redis === "disabled" || redis === "not_configured"
            ? "neutral"
            : "warning",
      detail:
        redis === "disabled" || redis === "not_configured"
          ? "Optional cache is disabled; screening still works without it."
          : redis === "ok"
            ? "Optional signal cache is connected."
            : "Optional cache is unreachable.",
    },
    {
      label: "Selected integration API key",
      value: status.screening.configured ? "configured" : "not configured",
      tone: status.screening.configured ? "primary" : "warning",
      detail: status.screening.configured
        ? "Owner-scoped API key is available for screening and campaign integration calls."
        : "Create or connect an active API key owned by your signed-in wallet.",
    },
    {
      label: "Attestation lookups",
      value: attestations ? sourceStateLabel(attestations) : "not checked",
      tone: attestations ? sourceStateTone(attestations) : "neutral",
      detail: attestations
        ? "Reported by the latest saved screening run."
        : "Run a screening to see whether SAS attestation lookups are configured.",
    },
  ];
}

export function BackendStatusPanel({
  status,
  latestRun,
}: {
  status: BackendStatusSnapshot | undefined;
  latestRun: ScreeningRun | null;
}) {
  const items = buildItems(status, latestRun);

  return (
    <Panel
      title="Backend and data-source status"
      description="Live readiness reported by the CredLayer backend. Degraded sources are shown as unavailable rather than hidden."
    >
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-border bg-background/40 p-3.5"
          >
            <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {item.label}
            </dt>
            <dd className="mt-2 flex flex-col gap-1.5">
              <TonePill tone={item.tone} dot>
                {item.value}
              </TonePill>
              <span className="text-[11px] leading-4 text-muted-foreground">
                {item.detail}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
