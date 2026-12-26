"use client";

import { useMemo, useState } from "react";
import { Waypoints } from "lucide-react";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import {
  formatDateTime,
  formatPercent,
  formatScore,
  humanizeSignal,
  shortAddress,
} from "../../lib/console/format";
import { useScreeningSession } from "../../lib/console/screening-context";
import type {
  ScreeningCluster,
  WalletAssessment,
} from "../../lib/console/types";
import { ClusterGraph } from "./cluster-graph";
import { EvidenceList, FactorCard } from "./evidence";
import {
  CopyButton,
  InlineAlert,
  PageHeader,
  Panel,
  RiskBadge,
  TonePill,
} from "./ui";

function ClusterMembers({
  cluster,
  assessmentByAddress,
}: {
  cluster: ScreeningCluster;
  assessmentByAddress: Map<string, WalletAssessment>;
}) {
  const memberSet = new Set(cluster.members);
  const externalAddresses: string[] = [];
  const seen = new Set<string>();
  for (const signal of cluster.sharedSignals) {
    for (const reference of signal.evidence ?? []) {
      if (!reference.startsWith("wallet:")) continue;
      const address = reference.slice("wallet:".length);
      if (memberSet.has(address) || seen.has(address)) continue;
      seen.add(address);
      externalAddresses.push(address);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="cluster-members-heading">
        <h3
          id="cluster-members-heading"
          className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          Cohort members ({cluster.members.length})
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {cluster.members.map((address) => {
            const assessment = assessmentByAddress.get(address);
            return (
              <div
                key={address}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="truncate font-mono text-[11px]"
                      title={address}
                    >
                      {shortAddress(address, 8, 8)}
                    </span>
                    <CopyButton value={address} label="Copy member address" />
                  </div>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Score {formatScore(assessment?.riskScore)} · confidence{" "}
                    {formatPercent(assessment?.confidence)}
                  </p>
                </div>
                <RiskBadge level={assessment?.riskLevel ?? "unknown"} />
              </div>
            );
          })}
        </div>
      </section>

      {externalAddresses.length > 0 && (
        <section aria-labelledby="cluster-external-heading">
          <h3
            id="cluster-external-heading"
            className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            Addresses referenced in evidence ({externalAddresses.length})
          </h3>
          <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
            These addresses appear in rule evidence but were not part of the
            submitted cohort. They are context, not screened members.
          </p>
          <ul className="mt-3 flex flex-col gap-2">
            {externalAddresses.map((address) => (
              <li
                key={address}
                className="flex items-center gap-2 rounded-lg border border-dashed border-border bg-background/30 px-3 py-2"
              >
                <span className="break-all font-mono text-[11px] text-muted-foreground">
                  {address}
                </span>
                <CopyButton value={address} label="Copy referenced address" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ClustersView() {
  const { latestRun } = useScreeningSession();
  const [selectedIndex, setSelectedIndex] = useState(0);

  const assessmentByAddress = useMemo(() => {
    const map = new Map<string, WalletAssessment>();
    for (const assessment of latestRun?.response.assessments ?? []) {
      map.set(assessment.address, assessment);
    }
    return map;
  }, [latestRun]);

  const riskByAddress = useMemo(() => {
    const map = new Map<string, string>();
    for (const assessment of latestRun?.response.assessments ?? []) {
      map.set(assessment.address, assessment.riskLevel);
    }
    return map;
  }, [latestRun]);

  if (!latestRun) {
    return (
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
        <PageHeader
          eyebrow="Cluster analysis"
          title="Connected wallet groups"
          description="Clusters group submitted wallets that share screening signals such as a common funding source or synchronized activity."
        />
        <Panel>
          <Empty
            icon={Waypoints}
            title="No screening results in this session"
            description="Run a wallet cohort screening to analyze clusters. Cluster data comes from the latest screening response held in this browser session; the API does not persist screening history."
          />
          <div className="mt-4 flex justify-center">
            <Button href="/app/screening">Screen wallets</Button>
          </div>
        </Panel>
      </div>
    );
  }

  const clusters = latestRun.response.clusters ?? [];
  const summary = latestRun.response.summary;

  if (clusters.length === 0) {
    return (
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
        <PageHeader
          eyebrow="Cluster analysis"
          title="Connected wallet groups"
          description={`Latest screening run from ${formatDateTime(latestRun.ranAt)} with ${summary.walletsScreened} wallets.`}
          actions={
            <Button href="/app/screening" variant="outline">
              New screening
            </Button>
          }
        />
        <Panel>
          <Empty
            icon={Waypoints}
            title="No clusters were flagged in this run"
            description="Clusters form when submitted wallets share screening signals backed by observed transaction evidence. No shared signals met the configured thresholds, or transaction evidence was limited. Absence of a cluster is not proof that wallets are independent."
          />
          <div className="mt-4 flex justify-center">
            <Button href="/app/screening" variant="outline">
              Review assessment limitations
            </Button>
          </div>
        </Panel>
        <InlineAlert tone="neutral" title="How to read this">
          Cluster results are advisory. Shared behavior does not prove shared
          ownership, and missing evidence is uncertainty rather than a finding.
        </InlineAlert>
      </div>
    );
  }

  const safeIndex = Math.min(selectedIndex, clusters.length - 1);
  const cluster = clusters[safeIndex];

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Cluster analysis"
        title="Connected wallet groups"
        description={`Latest screening run from ${formatDateTime(latestRun.ranAt)}. Clusters link wallets through shared screening signals and the evidence returned by the rules engine.`}
        actions={
          <Button href="/app/screening" variant="outline">
            New screening
          </Button>
        }
      />

      <InlineAlert tone="neutral" title="Advisory cluster evidence">
        Clusters group wallets that share observed screening signals (for example
        common funding or synchronized activity). Shared behavior does not prove
        common ownership, and these results never instruct a launchpad to reject
        a wallet.
      </InlineAlert>

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="Clusters in this screening run" className="flex flex-col gap-2">
          {clusters.map((item, index) => {
            const active = index === safeIndex;
            return (
              <button
                key={`${item.members[0] ?? "cluster"}-${index}`}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedIndex(index)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-primary/50 bg-primary/10"
                    : "border-border bg-card/60 hover:border-primary/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-semibold ${active ? "text-primary" : ""}`}
                  >
                    Cluster {index + 1}
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                    {item.members.length} members
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-muted-foreground">
                  {item.sharedSignals.map((signal) => humanizeSignal(signal.name)).join(" · ")}
                </p>
                <p className="mt-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {(item.evidence ?? []).length} evidence refs
                </p>
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            title={`Cluster ${safeIndex + 1}`}
            description={`${cluster.members.length} member wallets linked by ${cluster.sharedSignals.length} shared signal${cluster.sharedSignals.length === 1 ? "" : "s"}.`}
            actions={
              <div className="flex flex-wrap gap-1.5">
                {cluster.sharedSignals.slice(0, 3).map((signal) => (
                  <TonePill key={signal.name} tone="neutral">
                    {humanizeSignal(signal.name)}
                  </TonePill>
                ))}
              </div>
            }
          >
            <ClusterGraph cluster={cluster} riskByAddress={riskByAddress} />
          </Panel>

          <Panel title="Cluster members and referenced addresses">
            <ClusterMembers
              cluster={cluster}
              assessmentByAddress={assessmentByAddress}
            />
          </Panel>

          <Panel
            title={`Shared signals (${cluster.sharedSignals.length})`}
            description="Each rule that connected members of this cluster, with its weight and the evidence that triggered it."
          >
            {cluster.sharedSignals.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                The cluster response did not include shared signal details.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {cluster.sharedSignals.map((signal, index) => (
                  <FactorCard
                    key={`${signal.name}-${index}`}
                    factor={signal}
                  />
                ))}
              </div>
            )}
          </Panel>

          <Panel
            title="Cluster evidence references"
            description="Transaction signatures (tx:) and wallet addresses (wallet:) cited by the rules for this cluster."
          >
            {cluster.evidence && cluster.evidence.length > 0 ? (
              <EvidenceList references={cluster.evidence} />
            ) : (
              <p className="text-xs text-muted-foreground">
                No cluster-level evidence references were returned. Per-signal
                evidence is listed above.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
