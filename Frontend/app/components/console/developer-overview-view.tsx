"use client";

import { useMemo } from "react";
import { Activity, BookText, Code2, KeyRound, RefreshCw } from "lucide-react";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import { SkeletonList } from "../ui";
import {
  toClientIssue,
  useApiKeys,
  useConsoleStatus,
  useUsage,
} from "../../lib/console/client";
import { useConsoleAuth } from "../../lib/console/auth-context";
import { formatDateTime, shortAddress } from "../../lib/console/format";
import { BackendReadinessSummary } from "./backend-readiness-summary";
import { RequestLogTable } from "./request-log-table";
import {
  CopyButton,
  InlineAlert,
  Metric,
  PageHeader,
  Panel,
  TonePill,
} from "./ui";

export function DeveloperOverviewView() {
  const { session } = useConsoleAuth();
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const ownerWallet = session?.walletAddress ?? null;

  const keysQuery = useApiKeys(Boolean(ownerWallet));
  const usageQuery = useUsage(Boolean(ownerWallet));

  const keys = keysQuery.data ?? null;
  const keysIssue = keysQuery.error ? toClientIssue(keysQuery.error) : null;

  const keysErrorState =
    keysIssue?.code === "BACKEND_DATABASE_UNAVAILABLE" ||
    keysIssue?.status === 503 ||
    keysIssue?.status === 502 ||
    keysIssue?.status === 500;

  const logs = usageQuery.data?.logs ?? null;
  const derivedStats = useMemo(() => {
    if (!logs) return null;
    return {
      totalRequests: logs.length,
      successful: logs.filter(
        (log) => log.statusCode >= 200 && log.statusCode < 300
      ).length,
      errors: logs.filter((log) => log.statusCode >= 400).length,
      unauthorized: logs.filter(
        (log) => log.statusCode === 401 || log.statusCode === 403
      ).length,
      rateLimited: logs.filter((log) => log.statusCode === 429).length,
    };
  }, [logs]);

  const stats = usageQuery.data?.stats ?? null;
  const effectiveStats = stats ?? derivedStats;
  const statsIssue = usageQuery.data?.statsError ?? null;
  const logsIssue =
    usageQuery.data?.logsError ??
    (usageQuery.error ? toClientIssue(usageQuery.error) : null);
  const usageUnavailable = Boolean(statsIssue && logsIssue);
  const usageNote = !ownerWallet
    ? "Connect a wallet or operator key to load usage."
    : usageUnavailable
      ? (logsIssue?.message ?? statsIssue?.message ?? "Usage unavailable.")
      : stats
        ? "Aggregate across all recorded requests."
        : derivedStats
          ? `Derived from the latest ${derivedStats.totalRequests} logged requests.`
          : "Loading usage…";

  const activeKeys = keys?.filter((key) => key.isActive).length ?? 0;

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Developer console"
        title="Developer overview"
        description="API key status and request usage for server-side CredLayer integrations."
        actions={
          <>
            <Button href="/developers/api-keys">
              <KeyRound className="size-4" aria-hidden="true" />
              Manage API keys
            </Button>
            <Button href="/developers/docs" variant="outline">
              <BookText className="size-4" aria-hidden="true" />
              API reference
            </Button>
          </>
        }
      />

      <Panel
        title="Operator API key"
        description="Used by the console to call campaign endpoints server-side. The secret is held in an HttpOnly cookie and is never readable by page scripts."
      >
        {status?.operator.connected ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <TonePill tone="primary" dot>
                Connected
              </TonePill>
              <span className="font-mono text-xs text-muted-foreground">
                {status.operator.prefix}…
              </span>
            </div>
            <dl className="grid gap-x-8 gap-y-2 text-xs sm:grid-cols-3">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Owner wallet
                </dt>
                <dd className="mt-1 flex items-center gap-2">
                  <span className="font-mono">
                    {status.operator.ownerWallet
                      ? shortAddress(status.operator.ownerWallet, 8, 8)
                      : "—"}
                  </span>
                  {status.operator.ownerWallet && (
                    <CopyButton
                      value={status.operator.ownerWallet}
                      label="Copy owner wallet"
                    />
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Connected at
                </dt>
                <dd className="mt-1 font-mono">
                  {formatDateTime(status.operator.connectedAt)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Scope
                </dt>
                <dd className="mt-1">Campaigns owned by this wallet</dd>
              </div>
            </dl>
          </div>
        ) : (
          <InlineAlert
            tone="neutral"
            title="No operator API key connected"
            action={
              <Button href="/developers/api-keys" variant="outline" size="sm">
                Create or connect a key
              </Button>
            }
          >
            Operator keys unlock the Campaigns module. You can still screen
            wallet cohorts without one.
          </InlineAlert>
        )}
      </Panel>

      <BackendReadinessSummary
        status={status}
        failed={Boolean(statusQuery.error)}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Metric
          label="Active API keys"
          value={keys ? activeKeys : "—"}
          hint={
            keysIssue
              ? keysIssue.message
              : !ownerWallet
                ? "No owner wallet connected."
                : `${keys?.length ?? 0} total key records`
          }
        />
        <Metric
          label="Total requests"
          value={effectiveStats ? effectiveStats.totalRequests : "—"}
          hint={usageNote}
        />
        <Metric
          label="Successful"
          value={effectiveStats ? effectiveStats.successful : "—"}
          hint={effectiveStats ? "2xx responses" : usageNote}
        />
        <Metric
          label="Errors"
          value={effectiveStats ? effectiveStats.errors : "—"}
          hint={effectiveStats ? "4xx and 5xx responses" : usageNote}
        />
        <Metric
          label="Unauthorized / limited"
          value={
            effectiveStats
              ? effectiveStats.unauthorized + effectiveStats.rateLimited
              : "—"
          }
          hint={
            effectiveStats
              ? `${effectiveStats.unauthorized} unauthorized · ${effectiveStats.rateLimited} rate limited`
              : usageNote
          }
        />
      </div>

      {keysIssue && (
        <InlineAlert
          tone={keysErrorState ? "warning" : "danger"}
          title="API keys could not be loaded"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void keysQuery.mutate()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        >
          {keysIssue.message}
        </InlineAlert>
      )}

      <Panel
        title="Recent request activity"
        description={
          ownerWallet
            ? `Requests recorded against API keys owned by ${shortAddress(ownerWallet, 6, 6)}. Console polling is not logged as API usage.`
            : "Requests recorded against your API keys."
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void keysQuery.mutate();
              void usageQuery.mutate();
            }}
            disabled={usageQuery.isValidating}
          >
            <RefreshCw
              className={`size-3.5 ${usageQuery.isValidating ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      >
        {!ownerWallet ? (
          <Empty
            icon={Activity}
            title="No owner wallet available"
            description="Connect a Solana wallet, or connect an operator API key, to load request activity for that owner wallet."
          />
        ) : usageQuery.isLoading && !usageQuery.data ? (
          <SkeletonList count={4} />
        ) : (
          <RequestLogTable
            logs={logs}
            loading={usageQuery.isLoading}
            error={logsIssue}
            onRetry={() => void usageQuery.mutate()}
          />
        )}
      </Panel>

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="API keys">
          <p className="text-xs leading-5 text-muted-foreground">
            Create, connect, or revoke per-owner keys. Secrets are shown once at
            creation.
          </p>
          <Button
            href="/developers/api-keys"
            variant="outline"
            size="sm"
            className="mt-4"
          >
            <KeyRound className="size-3.5" aria-hidden="true" />
            Manage keys
          </Button>
        </Panel>
        <Panel title="API reference">
          <p className="text-xs leading-5 text-muted-foreground">
            Screening, campaigns, keys, and usage endpoints with exact request
            and response fields.
          </p>
          <Button
            href="/developers/docs"
            variant="outline"
            size="sm"
            className="mt-4"
          >
            <BookText className="size-3.5" aria-hidden="true" />
            Read reference
          </Button>
        </Panel>
        <Panel title="SDK and integration">
          <p className="text-xs leading-5 text-muted-foreground">
            Server-side integration patterns for calling CredLayer from your
            launchpad backend.
          </p>
          <Button
            href="/developers/sdk"
            variant="outline"
            size="sm"
            className="mt-4"
          >
            <Code2 className="size-3.5" aria-hidden="true" />
            Integration guide
          </Button>
        </Panel>
      </div>
    </div>
  );
}
