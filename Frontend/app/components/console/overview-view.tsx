"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Flag,
  KeyRound,
  RefreshCw,
  ScanSearch,
} from "lucide-react";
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
import { BackendStatusPanel } from "./backend-status-panel";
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
import { useConnectedWalletAddress } from "./use-connected-wallet";

export function OverviewView() {
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const walletAddress = useConnectedWalletAddress();
  const ownerWallet = status?.operator.ownerWallet ?? walletAddress ?? null;
  const operatorConnected = Boolean(status?.operator.connected);

  const campaignsQuery = useCampaigns(operatorConnected);
  const usageQuery = useUsage(ownerWallet);
  const { runs, latestRun } = useScreeningSession();

  const campaigns = campaignsQuery.data?.campaigns ?? null;
  const campaignsIssue = campaignsQuery.error
    ? toClientIssue(campaignsQuery.error)
    : null;
  const usageIssue = usageQuery.data?.logsError ?? (
    usageQuery.error ? toClientIssue(usageQuery.error) : null
  );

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

      <BackendStatusPanel status={status} latestRun={latestRun} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Metric
          label="Campaigns"
          value={
            !operatorConnected ? "—" : campaigns ? campaigns.length : "—"
          }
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
              ? `${formatDateTime(latestRun.ranAt)} · this session`
              : "No screening run in this browser session."
          }
        />
        <Metric
          label="Flagged wallets"
          value={
            summary ? summary.highRisk + summary.mediumRisk : "—"
          }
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
          description="Latest screening run in this browser session. The API does not store screening history."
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
              title="No screening this session"
              description="Run a wallet cohort screening to see the risk distribution. Screening results stay in this browser session only."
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
          title="Session screening runs"
          description="Runs made from this browser session. These are not persisted by the API."
        >
          {runs.length === 0 ? (
            <Empty
              icon={ScanSearch}
              title="No runs recorded"
              description="Submit a wallet list on the Wallet screening page to record a run in this session."
            />
          ) : (
            <ol className="divide-y divide-border">
              {runs.slice(0, 6).map((run) => (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium">
                      {run.response.summary.walletsScreened} wallets screened
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatDateTime(run.ranAt)}
                    </p>
                  </div>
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
                  </div>
                </li>
              ))}
            </ol>
          )}
          {runs.length > 1 && (
            <p className="mt-4 text-[11px] text-muted-foreground">
              Showing the {Math.min(runs.length, 6)} most recent runs.{" "}
              <Link href="/app/screening" className="text-primary underline underline-offset-4">
                Open the latest results
              </Link>
              .
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
