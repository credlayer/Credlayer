"use client";

import {
  Activity,
  ArrowRight,
  Flag,
  KeyRound,
  RefreshCw,
  ScanSearch,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import { SkeletonList } from "../ui";
import {
  toClientIssue,
  useCampaigns,
  useConsoleStatus,
  useUsage,
} from "../../lib/console/client";
import {
  assessmentModeLabel,
  formatDateTime,
  shortAddress,
  sourceStateLabel,
} from "../../lib/console/format";
import { useScreeningSession } from "../../lib/console/screening-context";
import { useConsoleAuth } from "../../lib/console/auth-context";
import { RequestLogTable } from "./request-log-table";
import { RiskDistribution } from "./risk-distribution";
import {
  CampaignStatusBadge,
  InlineAlert,
  Metric,
  PageHeader,
  Panel,
  TonePill,
} from "./ui";

export function OverviewView() {
  const router = useRouter();
  const { session } = useConsoleAuth();
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const ownerWallet = session?.walletAddress ?? null;
  const operatorConnected = Boolean(status?.operator.connected);

  const campaignsQuery = useCampaigns(operatorConnected);
  const usageQuery = useUsage(Boolean(ownerWallet));
  const {
    runs,
    latestRun,
    openRun,
    deleteRun,
    hasMore,
    isLoading: runsLoading,
    loadMore,
    error: runsError,
  } = useScreeningSession();
  const runsIssue = runsError ? toClientIssue(runsError) : null;

  const campaigns = campaignsQuery.data?.campaigns ?? null;
  const campaignsIssue = campaignsQuery.error
    ? toClientIssue(campaignsQuery.error)
    : null;
  const usageIssue =
    usageQuery.data?.logsError ??
    (usageQuery.error ? toClientIssue(usageQuery.error) : null);

  const summary = latestRun?.response.summary;
  const campaignsByStatus = campaigns
    ? campaigns.reduce<Record<string, number>>((accumulator, campaign) => {
        accumulator[campaign.screeningStatus] =
          (accumulator[campaign.screeningStatus] ?? 0) + 1;
        return accumulator;
      }, {})
    : null;

  const usageStats = usageQuery.data?.stats ?? null;
  const usageStatsIssue = usageQuery.data?.statsError ?? null;

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Operator overview"
        title="Screening overview"
        description="Advisory wallet-risk assessments, campaign status, and data-source health for Solana launchpad allocations."
        actions={
          <>
            <Button href="/app/screening">
              <ScanSearch className="size-4" aria-hidden="true" />
              New screening
            </Button>
            <Button href="/app/campaigns" variant="outline">
              Campaigns
            </Button>
          </>
        }
      />

      {statusQuery.error && (
        <InlineAlert
          tone="danger"
          title="Console status unavailable"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void statusQuery.mutate()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        >
          {toClientIssue(statusQuery.error).message}
        </InlineAlert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/60 px-4 py-3">
        <div>
          <p className="text-xs font-medium">Backend readiness</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Detailed data-source health is available on the developer dashboard.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <TonePill
            tone={
              !status
                ? statusQuery.error
                  ? "danger"
                  : "neutral"
                : !status.backend.reachable
                  ? "danger"
                  : status.backend.ready
                    ? "primary"
                    : "warning"
            }
            dot
          >
            {!status
              ? statusQuery.error
                ? "Unavailable"
                : "Checking"
              : !status.backend.reachable
                ? "Unreachable"
                : status.backend.ready
                  ? "Ready"
                  : "Degraded"}
          </TonePill>
          <Button href="/developers" variant="ghost" size="sm">
            Details
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Metric
          label="Campaigns"
          value={!operatorConnected ? "—" : campaigns ? campaigns.length : "—"}
          hint={
            !operatorConnected
              ? "Connect an operator API key to load campaigns."
              : campaignsIssue
                ? campaignsIssue.message
                : campaigns
                  ? "Scoped to the connected operator key."
                  : "Loading campaigns…"
          }
        />
        <Metric
          label="Latest screening"
          value={latestRun ? latestRun.response.summary.walletsScreened : "—"}
          hint={
            latestRun
              ? `${formatDateTime(latestRun.ranAt)} · saved history`
              : runsLoading
                ? "Loading saved screenings…"
                : "No saved screening runs."
          }
        />
        <Metric
          label="Flagged wallets"
          value={summary ? summary.highRisk + summary.mediumRisk : "—"}
          hint={
            summary
              ? `${summary.highRisk} high · ${summary.mediumRisk} medium`
              : "Run a screening to assess wallet risk."
          }
        />
        <Metric
          label="Clusters flagged"
          value={summary ? summary.clustersFlagged : "—"}
          hint={
            summary
              ? "Groups connected by shared screening signals."
              : "Clusters appear with screening results."
          }
        />
        <Metric
          label="API requests"
          value={usageStats ? usageStats.totalRequests : "—"}
          hint={
            !ownerWallet
              ? "Connect a wallet to load request usage."
              : usageStatsIssue
                ? usageStatsIssue.message
                : usageStats
                  ? `${usageStats.successful} successful · ${usageStats.errors} errors`
                  : "Loading request usage…"
          }
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Wallet assessment summary"
          description="Latest saved screening run for your signed-in wallet."
          actions={
            latestRun ? (
              <Button href="/app/screening" variant="ghost" size="sm">
                Open results
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            ) : undefined
          }
        >
          {latestRun && summary ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <Activity className="size-3.5" aria-hidden="true" />
                  {formatDateTime(latestRun.ranAt)}
                </span>
                <TonePill
                  tone={
                    latestRun.response.assessmentMode === "complete"
                      ? "primary"
                      : "warning"
                  }
                >
                  {assessmentModeLabel(latestRun.response.assessmentMode)}
                </TonePill>
              </div>
              <RiskDistribution summary={summary} />
              {latestRun.response.sources && (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
                  <TonePill
                    tone={
                      latestRun.response.sources.transactions === "ok"
                        ? "primary"
                        : "warning"
                    }
                  >
                    Transactions:{" "}
                    {sourceStateLabel(latestRun.response.sources.transactions)}
                  </TonePill>
                  <TonePill
                    tone={
                      latestRun.response.sources.attestations === "ok"
                        ? "primary"
                        : latestRun.response.sources.attestations ===
                            "not_configured"
                          ? "neutral"
                          : "warning"
                    }
                  >
                    Attestations:{" "}
                    {sourceStateLabel(latestRun.response.sources.attestations)}
                  </TonePill>
                </div>
              )}
            </div>
          ) : (
            <Empty
              icon={Activity}
              title={
                runsLoading
                  ? "Loading screening history"
                  : "No saved screening runs"
              }
              description="Run a wallet cohort screening to save an assessment and see its risk distribution."
            />
          )}
        </Panel>

        <Panel
          title="Campaign screening status"
          description="Campaign statuses for the connected operator API key."
          actions={
            operatorConnected ? (
              <Button href="/app/campaigns" variant="ghost" size="sm">
                View campaigns
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            ) : undefined
          }
        >
          {!operatorConnected ? (
            <Empty
              icon={KeyRound}
              title="Operator API key required"
              description="Campaigns are scoped server-side to an API key's owner wallet. Create or connect a key to load campaign data."
            />
          ) : campaignsQuery.isLoading ? (
            <SkeletonList count={3} />
          ) : campaignsIssue ? (
            <InlineAlert
              tone="warning"
              title="Campaign data unavailable"
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void campaignsQuery.mutate()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Retry
                </Button>
              }
            >
              {campaignsIssue.message}
            </InlineAlert>
          ) : !campaigns || campaigns.length === 0 ? (
            <Empty
              icon={Flag}
              title="No campaigns yet"
              description="Create a campaign to import participant wallets and track screening status."
            />
          ) : (
            <ul className="divide-y divide-border">
              {Object.entries(campaignsByStatus ?? {}).map(([state, count]) => (
                <li
                  key={state}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <CampaignStatusBadge status={state} />
                  <span className="text-sm font-semibold tabular-nums">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Recent API activity"
          description={
            ownerWallet
              ? `Requests recorded for ${shortAddress(ownerWallet, 6, 6)}.`
              : "API requests recorded against your API keys."
          }
          actions={
            <Button href="/developers" variant="ghost" size="sm">
              Developer dashboard
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          }
        >
          {!ownerWallet ? (
            <Empty
              icon={Activity}
              title="No owner wallet available"
              description="Connect the Solana wallet that owns your API keys, or connect an operator key, to load request activity."
            />
          ) : (
            <RequestLogTable
              logs={usageQuery.data?.logs}
              loading={usageQuery.isLoading}
              error={usageIssue}
              onRetry={() => void usageQuery.mutate()}
              limit={8}
            />
          )}
        </Panel>

        <Panel
          title="Screening history"
          description="Saved runs for your signed-in wallet. Open a run to review its full assessment."
        >
          {runsIssue ? (
            <InlineAlert tone="warning" title="Screening history unavailable">
              {runsIssue.message}
            </InlineAlert>
          ) : runs.length === 0 ? (
            <Empty
              icon={ScanSearch}
              title={runsLoading ? "Loading saved runs" : "No runs recorded"}
              description="Submit a wallet list on the Wallet screening page to save a screening run."
            />
          ) : (
            <ol className="divide-y divide-border">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    className="min-w-0 text-left"
                    onClick={() => {
                      void openRun(run.id)
                        .then(() => router.push("/app/screening"))
                        .catch((error: unknown) =>
                          toast.error(
                            error instanceof Error
                              ? error.message
                              : "Could not open this screening run."
                          )
                        );
                    }}
                  >
                    <p className="text-xs font-medium">
                      {run.response.summary.walletsScreened} wallets screened
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatDateTime(run.ranAt)}
                    </p>
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <TonePill tone="danger">
                      {run.response.summary.highRisk} high
                    </TonePill>
                    <TonePill tone="warning">
                      {run.response.summary.mediumRisk} medium
                    </TonePill>
                    <TonePill tone="neutral">
                      {run.response.summary.clustersFlagged} clusters
                    </TonePill>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete screening run from ${formatDateTime(run.ranAt)}`}
                      onClick={() => {
                        void deleteRun(run.id).catch((error: unknown) =>
                          toast.error(
                            error instanceof Error
                              ? error.message
                              : "Could not delete this screening run."
                          )
                        );
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {hasMore && (
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => void loadMore()}
              disabled={runsLoading}
            >
              Load more history
            </Button>
          )}
        </Panel>
      </div>
    </div>
  );
}
