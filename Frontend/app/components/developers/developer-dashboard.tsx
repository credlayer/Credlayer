"use client";

import { Code2 } from "lucide-react";
import { Shell } from "../layout/app-shell";
import { Empty, Stat, StyledCard } from "../shared/common-components";
import { Button, SkeletonStat, SkeletonList } from "../ui";
import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { useAppClient } from "../../lib/client-provider";
import {
  useApiKeys,
  useRequestLogs,
  useRequestLogStats,
} from "../../lib/hooks";
import { useConsoleStatus } from "../../lib/console/client";
import { useScreeningSession } from "../../lib/console/screening-context";
import { BackendStatusPanel } from "../console/backend-status-panel";

export function DeveloperDashboardPage() {
  const client = useAppClient();
  const connectedWallet = useConnectedWallet(client);
  const walletAddress = connectedWallet?.account.address;
  const statusQuery = useConsoleStatus();
  const { latestRun } = useScreeningSession();

  const {
    data: apiKeys,
    isLoading: keysLoading,
    error: keysError,
    mutate: refreshKeys,
  } = useApiKeys(walletAddress);
  const {
    data: requestLogs,
    isLoading: logsLoading,
    error: logsError,
    mutate: refreshLogs,
  } = useRequestLogs(walletAddress, 100);
  const {
    data: requestStats,
    isLoading: statsLoading,
    error: statsError,
    mutate: refreshStats,
  } = useRequestLogStats(walletAddress);
  const isLoading = keysLoading || logsLoading || statsLoading;
  const activeApiKeys = apiKeys?.filter((key) => key.isActive).length ?? 0;
  const totalApiKeys = apiKeys?.length ?? 0;

  // The aggregate endpoint is not limited to the latest 100 log rows. Keep
  // the log-derived fallback useful if an older backend is temporarily live.
  const totalRequests = requestStats?.totalRequests ?? requestLogs?.length ?? 0;
  const successRequests =
    requestStats?.successful ??
    requestLogs?.filter((r) => r.statusCode >= 200 && r.statusCode < 300)
      .length ??
    0;
  const errorRequests =
    requestStats?.errors ??
    requestLogs?.filter((r) => r.statusCode >= 400).length ??
    0;
  const unauthorizedRequests =
    requestStats?.unauthorized ??
    requestLogs?.filter((r) => r.statusCode === 401 || r.statusCode === 403)
      .length ??
    0;
  const rateLimitedRequests =
    requestStats?.rateLimited ??
    requestLogs?.filter((r) => r.statusCode === 429).length ??
    0;

  const getStatusBgColor = (statusCode: number) => {
    if (statusCode >= 200 && statusCode < 300)
      return "bg-green-500/10 text-green-500";
    if (statusCode >= 400 && statusCode < 500)
      return "bg-yellow-500/10 text-yellow-500";
    return "bg-red-500/10 text-red-500";
  };

  if (!walletAddress) {
    return (
      <Shell title="Developer dashboard" eyebrow="Developer console" developer>
        <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10">
          <div className="mb-5">
            <BackendStatusPanel
              status={statusQuery.data}
              latestRun={latestRun}
            />
          </div>
          <StyledCard>
            <div className="py-12 text-center text-sm text-muted-foreground">
              Connect your wallet to view developer dashboard
            </div>
          </StyledCard>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Developer dashboard" eyebrow="Developer console" developer>
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-10">
        <BackendStatusPanel status={statusQuery.data} latestRun={latestRun} />
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
          {isLoading ? (
            <>
              <SkeletonStat />
              <SkeletonStat />
              <SkeletonStat />
              <SkeletonStat />
              <SkeletonStat />
            </>
          ) : (
            <>
              <Stat
                label="Active API Keys"
                value={keysError ? "—" : activeApiKeys.toString()}
                note={
                  keysError ? "Could not load keys" : `${totalApiKeys} total`
                }
              />
              <Stat
                label="Total Requests"
                value={statsError && logsError ? "—" : totalRequests.toString()}
                note={
                  statsError && logsError
                    ? "Could not load usage"
                    : "All API calls"
                }
              />
              <Stat
                label="Successful"
                value={
                  statsError && logsError ? "—" : successRequests.toString()
                }
                note={
                  statsError && logsError
                    ? "Could not load usage"
                    : "2xx responses"
                }
              />
              <Stat
                label="Errors"
                value={statsError && logsError ? "—" : errorRequests.toString()}
                note={
                  statsError && logsError
                    ? "Could not load usage"
                    : "4xx/5xx responses"
                }
              />
              <Stat
                label="Unauthorized/Rate Limited"
                value={
                  statsError && logsError
                    ? "—"
                    : (unauthorizedRequests + rateLimitedRequests).toString()
                }
                note={
                  statsError && logsError
                    ? "Could not load usage"
                    : `${unauthorizedRequests} 401/403, ${rateLimitedRequests} 429`
                }
              />
            </>
          )}
        </div>
        {keysError && !logsError && (
          <StyledCard className="mt-5">
            <h2 className="font-semibold">Unable to load API keys</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Check your connection and retry before managing keys.
            </p>
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => void refreshKeys()}
            >
              Retry
            </Button>
          </StyledCard>
        )}
        <div className="mt-5">
          {logsLoading ? (
            <SkeletonList count={5} />
          ) : logsError ? (
            <StyledCard>
              <h2 className="font-semibold">Unable to load request activity</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Check your connection and try again. Your API usage data has not
                been changed.
              </p>
              <Button
                className="mt-4"
                variant="outline"
                onClick={() => {
                  void Promise.all([
                    refreshLogs(),
                    refreshStats(),
                    refreshKeys(),
                  ]);
                }}
              >
                Retry
              </Button>
            </StyledCard>
          ) : !requestLogs || requestLogs.length === 0 ? (
            <StyledCard>
              <Empty
                icon={Code2}
                title="No API requests yet"
                description={
                  activeApiKeys > 0
                    ? `You have ${activeApiKeys} active API key${activeApiKeys === 1 ? "" : "s"}. Make an authenticated API request to see usage and integration health.`
                    : keysError
                      ? "API keys could not be loaded. Retry the dashboard before creating a key."
                      : "Create an API key, then make an authenticated request to see usage and integration health."
                }
              />
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Button href="/developers/api-keys">Manage API keys</Button>
                <Button href="/developers/docs" variant="outline">
                  View setup guide
                </Button>
              </div>
            </StyledCard>
          ) : (
            <StyledCard>
              <h2 className="font-semibold border-b border-primary/20 pb-3 mb-4">
                Request Logs
              </h2>
              <div className="space-y-2 max-h-[600px] overflow-y-auto">
                {requestLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 rounded-lg border border-border bg-background/50 p-3 hover:bg-background transition-colors"
                  >
                    <div
                      className={`mt-1 size-2 rounded-full ${log.statusCode >= 200 && log.statusCode < 300 ? "bg-green-500" : log.statusCode >= 400 && log.statusCode < 500 ? "bg-yellow-500" : "bg-red-500"}`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-mono text-xs font-semibold">
                          {log.method}
                        </span>
                        <span className="font-mono text-xs truncate flex-1">
                          {log.endpoint}
                        </span>
                        <span
                          className={`font-mono text-xs px-2 py-0.5 rounded ${getStatusBgColor(log.statusCode)}`}
                        >
                          {log.statusCode}
                        </span>
                        {log.durationMs && (
                          <span className="text-xs text-muted-foreground">
                            {log.durationMs}ms
                          </span>
                        )}
                      </div>
                      {log.apiKeyId && (
                        <p className="text-xs text-muted-foreground mb-1">
                          Key: {log.apiKeyId.slice(0, 8)}...
                        </p>
                      )}
                      {log.errorMessage && (
                        <div className="mt-2 p-2 rounded bg-red-500/5 border border-red-500/20">
                          <p className="text-xs text-red-500 font-medium">
                            Error:
                          </p>
                          <p className="text-xs text-red-500/80 mt-1">
                            {log.errorMessage}
                          </p>
                        </div>
                      )}
                      {log.ipAddress && (
                        <p className="text-xs text-muted-foreground mt-1">
                          IP: {log.ipAddress}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(log.createdAt).toLocaleString()}
                      </p>
                      {(log.requestBody || log.responseBody) && (
                        <details className="mt-2">
                          <summary className="text-xs text-primary cursor-pointer hover:underline">
                            View request/response details
                          </summary>
                          <div className="mt-2 space-y-2">
                            {log.requestBody && (
                              <div>
                                <p className="text-xs text-muted-foreground mb-1">
                                  Request Body:
                                </p>
                                <pre className="text-xs bg-background/50 rounded p-2 overflow-auto">
                                  {JSON.stringify(log.requestBody, null, 2)}
                                </pre>
                              </div>
                            )}
                            {log.responseBody && (
                              <div>
                                <p className="text-xs text-muted-foreground mb-1">
                                  Response Body:
                                </p>
                                <pre className="text-xs bg-background/50 rounded p-2 overflow-auto">
                                  {JSON.stringify(log.responseBody, null, 2)}
                                </pre>
                              </div>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {errorRequests > 0 && (
                <div className="mt-4 p-4 rounded-lg border border-yellow-500/20 bg-yellow-500/5">
                  <p className="text-sm text-yellow-500">
                    <strong>{errorRequests}</strong> request
                    {errorRequests > 1 ? "s" : ""} failed.{" "}
                    {unauthorizedRequests > 0 &&
                      ` ${unauthorizedRequests} unauthorized (401/403).`}
                    {rateLimitedRequests > 0 &&
                      ` ${rateLimitedRequests} rate limited (429).`}
                  </p>
                </div>
              )}
            </StyledCard>
          )}
        </div>
      </div>
    </Shell>
  );
}
