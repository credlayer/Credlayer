"use client";

import { useState } from "react";
import { RiskBadge, TonePill } from "../../console/ui";
import {
  formatScore,
  humanizeSignal,
  normalizeRiskLevel,
} from "../../../lib/console/format";
import { SAMPLE_CLUSTER, type SampleRiskLevel } from "./sample-data";
import { SampleEvidenceChip } from "./preview-ui";

function riskColor(level: SampleRiskLevel | null): string {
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

export function ClustersPreview({ reducedMotion }: { reducedMotion: boolean }) {
  const [selectedNodeId, setSelectedNodeId] = useState(
    SAMPLE_CLUSTER.nodes[0].id
  );

  const selectedNode =
    SAMPLE_CLUSTER.nodes.find((node) => node.id === selectedNodeId) ??
    SAMPLE_CLUSTER.nodes[0];
  const selectedSignals = SAMPLE_CLUSTER.sharedSignals.filter((signal) =>
    selectedNode.signals.includes(signal.name)
  );
  const memberCount = SAMPLE_CLUSTER.nodes.filter(
    (node) => node.kind === "member"
  ).length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 sm:flex-row sm:gap-3">
      <div className="flex min-h-0 shrink-0 flex-col gap-2 sm:flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Cluster 1 · {memberCount} members
          </p>
          <TonePill tone="neutral">
            {SAMPLE_CLUSTER.sharedSignals.length} shared signals
          </TonePill>
        </div>

        <div
          className="relative h-[146px] shrink-0 overflow-hidden rounded-lg border border-border bg-background/40 sm:h-auto sm:min-h-0 sm:flex-1"
          role="group"
          aria-label="Cluster relationship graph. Select a node to see why it is linked."
        >
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {SAMPLE_CLUSTER.nodes.map((node, index) => (
              <line
                key={node.id}
                x1={50}
                y1={50}
                x2={node.x}
                y2={node.y}
                pathLength={100}
                className={
                  reducedMotion
                    ? undefined
                    : node.kind === "funder"
                      ? "preview-line-fade"
                      : "preview-line-draw"
                }
                style={
                  reducedMotion
                    ? undefined
                    : { animationDelay: `${80 + index * 90}ms` }
                }
                stroke={
                  node.kind === "funder"
                    ? "var(--muted-foreground)"
                    : "var(--primary)"
                }
                strokeOpacity={node.kind === "funder" ? 0.45 : 0.38}
                strokeWidth={node.kind === "funder" ? 0.3 : 0.35}
                strokeDasharray={node.kind === "funder" ? "6 5" : undefined}
                strokeLinecap="round"
              />
            ))}
          </svg>

          <div className="pointer-events-none absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border border-primary/50 bg-primary/10">
            <span className="font-mono text-sm font-semibold leading-none text-primary">
              {SAMPLE_CLUSTER.sharedSignals.length}
            </span>
            <span className="font-mono text-[7px] uppercase tracking-wider text-muted-foreground">
              signals
            </span>
          </div>

          {SAMPLE_CLUSTER.nodes.map((node, index) => {
            const active = node.id === selectedNodeId;
            return (
              <div
                key={node.id}
                className="absolute z-10"
                style={{ left: `${node.x}%`, top: `${node.y}%` }}
              >
                <div className="-translate-x-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedNodeId(node.id)}
                    aria-label={`${node.label}${
                      node.kind === "member"
                        ? " member wallet"
                        : " referenced address"
                    }${
                      node.riskLevel ? `, ${node.riskLevel} risk` : ""
                    }. Show why it is linked.`}
                    className="group relative flex size-8 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                  >
                    <span
                      className={`block ${
                        node.kind === "funder"
                          ? "size-2.5 rotate-45 border"
                          : "size-3 rounded-full border-2"
                      } ${
                        active
                          ? "ring-2 ring-primary/50 ring-offset-1 ring-offset-background"
                          : ""
                      } ${reducedMotion ? "" : "preview-pop"}`}
                      style={{
                        backgroundColor:
                          node.kind === "funder"
                            ? "var(--background)"
                            : riskColor(node.riskLevel),
                        borderColor:
                          node.kind === "funder"
                            ? "var(--muted-foreground)"
                            : "var(--background)",
                        animationDelay: reducedMotion
                          ? undefined
                          : `${140 + index * 80}ms`,
                      }}
                      aria-hidden="true"
                    />
                    <span
                      className={`pointer-events-none absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap font-mono text-[9px] leading-4 ${
                        active
                          ? "text-primary"
                          : node.kind === "funder"
                            ? "text-muted-foreground"
                            : "text-foreground"
                      }`}
                    >
                      {node.label}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        key={selectedNode.id}
        className="preview-rise flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto rounded-lg border border-border bg-background/40 px-2.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5 sm:py-2 sm:w-[42%] sm:flex-none sm:shrink-0"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-mono text-[10px] text-foreground">
              {selectedNode.id}
            </p>
            <p className="mt-0.5 hidden text-[9px] leading-4 text-muted-foreground sm:block">
              {selectedNode.note}
            </p>
          </div>
          {selectedNode.kind === "member" && selectedNode.riskLevel ? (
            <RiskBadge level={selectedNode.riskLevel} />
          ) : (
            <TonePill tone="neutral">Outside cohort</TonePill>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
            Why it is linked
          </p>
          {selectedSignals.map((signal) => (
            <div
              key={signal.name}
              className="rounded-md border border-border bg-card/60 px-2 py-0.5 sm:py-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold leading-3 sm:leading-4">
                  {humanizeSignal(signal.name)}
                </span>
                <span className="shrink-0 font-mono text-[9px] leading-3 text-muted-foreground sm:leading-4">
                  +{formatScore(signal.weight)} weight
                </span>
              </div>
              <p className="mt-0.5 line-clamp-1 text-[9px] leading-3 text-muted-foreground sm:leading-4">
                {signal.description}
              </p>
              <div className="mt-1 hidden flex-wrap gap-1 sm:flex">
                {signal.evidence.slice(0, 2).map((reference) => (
                  <SampleEvidenceChip key={reference} reference={reference} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
