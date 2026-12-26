"use client";

import { Activity, RefreshCw } from "lucide-react";
import { Empty } from "../shared/common-components";
import { Button } from "../ui";
import { SkeletonList } from "../ui";
import { formatDateTime } from "../../lib/console/format";
import type { ApiIssue, RequestLog } from "../../lib/console/types";
import { InlineAlert } from "./ui";

function statusTone(statusCode: number): string {
  if (statusCode >= 200 && statusCode < 300) {
    return "border-primary/35 bg-primary/10 text-primary";
  }
  if (statusCode >= 400 && statusCode < 500) {
    return "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  }
  return "border-destructive/40 bg-destructive/10 text-destructive";
}

export function RequestLogTable({
  logs,
  loading,
  error,
  onRetry,
  limit,
}: {
  logs: RequestLog[] | null | undefined;
  loading: boolean;
  error: ApiIssue | null | undefined;
  onRetry?: () => void;
  limit?: number;
}) {
  if (loading && !logs) {
    return <SkeletonList count={4} />;
  }

  if (error && !logs) {
    return (
      <InlineAlert
        tone="warning"
        title="Request activity unavailable"
        action={
          onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          ) : undefined
        }
      >
        {error.message}
      </InlineAlert>
    );
  }

  if (!logs || logs.length === 0) {
    return (
      <Empty
        icon={Activity}
        title="No API requests recorded yet"
        description="Usage appears after authenticated API-key requests reach the backend. Console requests to this BFF are not counted as API usage."
      />
    );
  }

  const rows = limit ? logs.slice(0, limit) : logs;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <caption className="sr-only">
          Recent API requests recorded for the owner wallet
        </caption>
        <thead>
          <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <th scope="col" className="py-2 pr-4 font-medium">
              Time
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Method
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Endpoint
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Status
            </th>
            <th scope="col" className="py-2 font-medium">
              Duration
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((log) => (
            <tr key={log.id} className="align-top">
              <td className="whitespace-nowrap py-2.5 pr-4 text-muted-foreground">
                {formatDateTime(log.createdAt)}
              </td>
              <td className="py-2.5 pr-4 font-mono font-semibold">
                {log.method}
              </td>
              <td className="max-w-[280px] py-2.5 pr-4">
                <span className="block truncate font-mono" title={log.endpoint}>
                  {log.endpoint}
                </span>
                {log.errorMessage && (
                  <span
                    className="mt-0.5 block truncate text-[11px] text-destructive"
                    title={log.errorMessage}
                  >
                    {log.errorMessage}
                  </span>
                )}
              </td>
              <td className="py-2.5 pr-4">
                <span
                  className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusTone(log.statusCode)}`}
                >
                  {log.statusCode}
                </span>
              </td>
              <td className="whitespace-nowrap py-2.5 font-mono text-muted-foreground">
                {log.durationMs != null ? `${log.durationMs} ms` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
