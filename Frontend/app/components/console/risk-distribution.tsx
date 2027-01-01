import type { ScreenSummary } from "../../lib/console/types";

export function RiskDistribution({ summary }: { summary: ScreenSummary }) {
  const segments = [
    {
      key: "high",
      label: "High risk",
      count: summary.highRisk,
      color: "var(--destructive)",
    },
    {
      key: "medium",
      label: "Medium risk",
      count: summary.mediumRisk,
      color: "#f59e0b",
    },
    {
      key: "low",
      label: "Low risk",
      count: summary.lowRisk,
      color: "var(--primary)",
    },
    {
      key: "unknown",
      label: "Unknown",
      count: summary.unknownRisk ?? 0,
      color: "rgba(156, 163, 175, 0.45)",
    },
  ];
  const total =
    segments.reduce((sum, segment) => sum + segment.count, 0) ||
    summary.walletsScreened;

  return (
    <div>
      <div
        className="flex h-3 w-full overflow-hidden rounded-full border border-border bg-muted"
        role="img"
        aria-label={segments
          .map((segment) => `${segment.label}: ${segment.count}`)
          .join(", ")}
      >
        {total > 0 &&
          segments.map((segment) =>
            segment.count > 0 ? (
              <div
                key={segment.key}
                style={{
                  width: `${(segment.count / total) * 100}%`,
                  backgroundColor: segment.color,
                }}
                title={`${segment.label}: ${segment.count}`}
              />
            ) : null
          )}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {segments.map((segment) => (
          <div
            key={segment.key}
            className="rounded-lg border border-border bg-background/40 px-3 py-2.5"
          >
            <dt className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: segment.color }}
                aria-hidden="true"
              />
              {segment.label}
            </dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">
              {segment.count}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
