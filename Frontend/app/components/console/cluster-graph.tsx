"use client";

import { useId } from "react";
import {
  normalizeRiskLevel,
  parseEvidenceRef,
  shortAddress,
} from "../../lib/console/format";
import type { ScreeningCluster } from "../../lib/console/types";

const MAX_MEMBER_NODES = 24;
const MAX_EXTERNAL_NODES = 10;

function riskColor(level: string | undefined): string {
  switch (normalizeRiskLevel(level)) {
    case "high":
      return "var(--destructive)";
    case "medium":
      return "#f59e0b";
    case "low":
      return "var(--primary)";
    default:
      return "var(--muted-foreground)";
  }
}

function ellipsePoint(
  index: number,
  count: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number
) {
  const angle = -Math.PI / 2 + (index / Math.max(count, 1)) * Math.PI * 2;
  return {
    x: cx + Math.cos(angle) * rx,
    y: cy + Math.sin(angle) * ry,
    angle,
  };
}

export function ClusterGraph({
  cluster,
  riskByAddress,
}: {
  cluster: ScreeningCluster;
  riskByAddress: Map<string, string>;
}) {
  const titleId = useId();
  const descId = useId();

  const memberSet = new Set(cluster.members);
  const externalAddresses: string[] = [];
  const seenExternal = new Set<string>();
  for (const signal of cluster.sharedSignals) {
    for (const reference of signal.evidence ?? []) {
      const { kind, value } = parseEvidenceRef(reference);
      if (kind !== "wallet") continue;
      if (memberSet.has(value) || seenExternal.has(value)) continue;
      seenExternal.add(value);
      externalAddresses.push(value);
    }
  }

  const shownMembers = cluster.members.slice(0, MAX_MEMBER_NODES);
  const shownExternal = externalAddresses.slice(0, MAX_EXTERNAL_NODES);
  const hasExternal = shownExternal.length > 0;

  const width = 760;
  const height = 500;
  const cx = width / 2;
  const cy = height / 2;
  const memberRx = hasExternal ? 170 : 230;
  const memberRy = hasExternal ? 105 : 140;
  const externalRx = 295;
  const externalRy = 200;

  const memberNodes = shownMembers.map((address, index) => ({
    address,
    ...ellipsePoint(index, shownMembers.length, cx, cy, memberRx, memberRy),
  }));
  const externalNodes = shownExternal.map((address, index) => ({
    address,
    ...ellipsePoint(
      index,
      shownExternal.length,
      cx,
      cy,
      externalRx,
      externalRy
    ),
  }));

  const description =
    `Cluster of ${cluster.members.length} screened wallets linked by ` +
    `${cluster.sharedSignals.length} shared signal${cluster.sharedSignals.length === 1 ? "" : "s"}: ` +
    cluster.sharedSignals
      .map((signal) => signal.name.replace(/_/g, " "))
      .join(", ") +
    (externalAddresses.length
      ? `. ${externalAddresses.length} additional address${externalAddresses.length === 1 ? "" : "es"} appear in the evidence outside the submitted cohort.`
      : ". No external addresses appear in the evidence.");

  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-border bg-background/40">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full min-w-[620px]"
        >
          <title id={titleId}>Wallet relationship graph for this cluster</title>
          <desc id={descId}>{description}</desc>

          <ellipse
            cx={cx}
            cy={cy}
            rx={memberRx}
            ry={memberRy}
            fill="none"
            stroke="var(--border)"
            strokeDasharray="2 7"
          />
          {hasExternal && (
            <ellipse
              cx={cx}
              cy={cy}
              rx={externalRx}
              ry={externalRy}
              fill="none"
              stroke="var(--border)"
              strokeDasharray="2 7"
              strokeOpacity={0.7}
            />
          )}

          {externalNodes.map((node) => (
            <line
              key={`edge-external-${node.address}`}
              x1={cx}
              y1={cy}
              x2={node.x}
              y2={node.y}
              stroke="var(--muted-foreground)"
              strokeOpacity={0.4}
              strokeWidth={1.25}
              strokeDasharray="4 5"
            />
          ))}
          {memberNodes.map((node) => (
            <line
              key={`edge-member-${node.address}`}
              x1={cx}
              y1={cy}
              x2={node.x}
              y2={node.y}
              stroke="var(--primary)"
              strokeOpacity={0.35}
              strokeWidth={1.5}
            />
          ))}

          {externalNodes.map((node) => (
            <g key={`node-external-${node.address}`}>
              <title>{`Referenced address (outside cohort): ${node.address}`}</title>
              <rect
                x={node.x - 6}
                y={node.y - 6}
                width={12}
                height={12}
                rx={2}
                fill="var(--background)"
                stroke="var(--muted-foreground)"
                strokeWidth={1.75}
              />
            </g>
          ))}

          {memberNodes.map((node) => (
            <g key={`node-member-${node.address}`}>
              <title>{`Cluster member: ${node.address}`}</title>
              <circle
                cx={node.x}
                cy={node.y}
                r={8.5}
                fill={riskColor(riskByAddress.get(node.address))}
                stroke="var(--background)"
                strokeWidth={2}
              />
            </g>
          ))}

          <circle
            cx={cx}
            cy={cy}
            r={38}
            fill="var(--primary)"
            fillOpacity={0.12}
            stroke="var(--primary)"
            strokeOpacity={0.55}
            strokeWidth={1.5}
          />
          <text
            x={cx}
            y={cy - 2}
            textAnchor="middle"
            style={{
              fill: "var(--primary)",
              fontFamily: "var(--font-mono)",
              fontSize: 17,
              fontWeight: 600,
            }}
          >
            {cluster.sharedSignals.length}
          </text>
          <text
            x={cx}
            y={cy + 14}
            textAnchor="middle"
            style={{
              fill: "var(--muted-foreground)",
              fontFamily: "var(--font-mono)",
              fontSize: 9,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            signals
          </text>

          {memberNodes.map((node) => {
            const anchor = Math.cos(node.angle) >= 0 ? "start" : "end";
            const labelX = node.x + (anchor === "start" ? 14 : -14);
            return (
              <text
                key={`label-member-${node.address}`}
                x={labelX}
                y={node.y + 4}
                textAnchor={anchor}
                style={{
                  fill: "var(--foreground)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 11,
                }}
              >
                {shortAddress(node.address, 4, 4)}
              </text>
            );
          })}

          {externalNodes.map((node) => {
            const anchor = Math.cos(node.angle) >= 0 ? "start" : "end";
            const labelX = node.x + (anchor === "start" ? 12 : -12);
            return (
              <text
                key={`label-external-${node.address}`}
                x={labelX}
                y={node.y + 4}
                textAnchor={anchor}
                style={{
                  fill: "var(--muted-foreground)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 10,
                }}
              >
                {shortAddress(node.address, 4, 4)}
              </text>
            );
          })}
        </svg>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: "var(--primary)" }}
            aria-hidden="true"
          />
          Screened cluster member (color shows individual risk level)
        </span>
        {hasExternal && (
          <span className="inline-flex items-center gap-2">
            <span
              className="size-2.5 rotate-45 border"
              style={{
                borderColor: "var(--muted-foreground)",
                backgroundColor: "var(--background)",
              }}
              aria-hidden="true"
            />
            Address referenced in evidence, outside the cohort
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span
            className="size-2.5 rounded-full border"
            style={{
              borderColor: "var(--primary)",
              backgroundColor:
                "color-mix(in srgb, var(--primary) 15%, transparent)",
            }}
            aria-hidden="true"
          />
          Shared-signal hub
        </span>
      </div>

      {(cluster.members.length > MAX_MEMBER_NODES ||
        externalAddresses.length > MAX_EXTERNAL_NODES) && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Graph shows {Math.min(cluster.members.length, MAX_MEMBER_NODES)} of{" "}
          {cluster.members.length} members and{" "}
          {Math.min(externalAddresses.length, MAX_EXTERNAL_NODES)} of{" "}
          {externalAddresses.length} referenced addresses. The full list is
          below.
        </p>
      )}
    </div>
  );
}
