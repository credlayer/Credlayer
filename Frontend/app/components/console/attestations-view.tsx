"use client";

import { BadgeCheck } from "lucide-react";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import {
  assessmentModeLabel,
  attestationStatusDescription,
  formatDateTime,
  shortAddress,
} from "../../lib/console/format";
import { useScreeningSession } from "../../lib/console/screening-context";
import type {
  AttestationEvidence,
  WalletAssessment,
} from "../../lib/console/types";
import {
  AttestationStatusBadge,
  CopyButton,
  InlineAlert,
  Metric,
  PageHeader,
  Panel,
  TonePill,
} from "./ui";

const STATUS_LEGEND: { status: string; verified: boolean }[] = [
  { status: "verified", verified: true },
  { status: "not_found", verified: false },
  { status: "unavailable", verified: false },
  { status: "expired", verified: false },
  { status: "invalid_issuer", verified: false },
];

function AttestationCard({
  assessment,
  attestation,
}: {
  assessment: WalletAssessment;
  attestation: AttestationEvidence | null;
}) {
  return (
    <article className="rounded-xl border border-border bg-card/60 p-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="break-all font-mono text-xs sm:text-sm">
              {assessment.address}
            </span>
            <CopyButton
              value={assessment.address}
              label="Copy wallet address"
            />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Screening assessment: {assessment.riskLevel} risk ·{" "}
            {assessment.assessmentType ?? "transaction_analysis"}
          </p>
        </div>
        {attestation ? (
          <AttestationStatusBadge
            status={attestation.status}
            verified={attestation.verified}
          />
        ) : (
          <TonePill tone="neutral">Not queried</TonePill>
        )}
      </header>

      {attestation ? (
        <>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            {attestationStatusDescription(attestation.status)}
          </p>

          {attestation.verified ? (
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 text-xs sm:grid-cols-4">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Attested risk level
                </dt>
                <dd className="mt-1 font-mono">
                  {attestation.riskLevel ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Trust score
                </dt>
                <dd className="mt-1 font-mono">
                  {attestation.trustScore ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Issuer
                </dt>
                <dd
                  className="mt-1 break-all font-mono"
                  title={attestation.issuer ?? undefined}
                >
                  {attestation.issuer
                    ? shortAddress(attestation.issuer, 8, 8)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Expires
                </dt>
                <dd className="mt-1 font-mono">
                  {formatDateTime(attestation.expiresAt)}
                </dd>
              </div>
              {attestation.attestationPda && (
                <div className="col-span-2 sm:col-span-4">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Attestation PDA
                  </dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <span className="break-all font-mono text-[11px] text-muted-foreground">
                      {attestation.attestationPda}
                    </span>
                    <CopyButton
                      value={attestation.attestationPda}
                      label="Copy attestation PDA"
                    />
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
              <span>
                Trust data is unavailable because this attestation was not
                accepted as verified evidence. It was not used as a risk signal.
              </span>
              {attestation.attestationPda && (
                <span className="break-all font-mono">
                  PDA: {attestation.attestationPda}
                </span>
              )}
            </div>
          )}

          <p className="mt-3 border-t border-border pt-3 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Source: {attestation.source}
          </p>
        </>
      ) : (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          No attestation lookup was performed for this wallet in this screening
          run. Missing attestation evidence is not a risk signal.
        </p>
      )}
    </article>
  );
}

export function AttestationsView() {
  const { latestRun } = useScreeningSession();

  if (!latestRun) {
    return (
      <div className="mx-auto flex max-w-350 flex-col gap-6">
        <PageHeader
          eyebrow="Attestations"
          title="Wallet-risk attestations"
          description="Attestation evidence is read from the Solana Attestation Service (SAS) relayer during a screening run and attached to each wallet assessment."
        />
        <Panel>
          <Empty
            icon={BadgeCheck}
            title="No saved screening results"
            description="Run a wallet screening to see any SAS attestations attached to the assessments. Only verified attestations carry trust data; missing or unavailable lookups are never treated as risk signals."
          />
          <div className="mt-4 flex justify-center">
            <Button href="/app/screening">Screen wallets</Button>
          </div>
        </Panel>
      </div>
    );
  }

  const assessments = latestRun.response.assessments ?? [];
  const attestationSource = latestRun.response.sources?.attestations;
  const queried = assessments.filter((assessment) => assessment.attestation);
  const verifiedCount = queried.filter(
    (assessment) => assessment.attestation?.verified
  ).length;
  const notFoundCount = queried.filter(
    (assessment) => assessment.attestation?.status === "not_found"
  ).length;
  const unavailableCount = queried.filter(
    (assessment) => assessment.attestation?.status === "unavailable"
  ).length;
  const notQueriedCount = assessments.length - queried.length;

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader
        eyebrow="Attestations"
        title="Wallet-risk attestations"
        description={`Attestation evidence from the latest screening run at ${formatDateTime(latestRun.ranAt)}. Verified values come from SAS attestations; everything else is shown as unavailable rather than implied.`}
        actions={
          <Button href="/app/screening" variant="outline">
            New screening
          </Button>
        }
      />

      {latestRun.response.assessmentMode === "partial_attestation_only" && (
        <InlineAlert
          tone="warning"
          title="Partial assessment — verified attestations only"
        >
          Solana transaction data was unavailable for this run. The assessments
          below come only from verified SAS attestations; no cohort analysis was
          performed.
        </InlineAlert>
      )}

      {attestationSource === "not_configured" && (
        <InlineAlert
          tone="neutral"
          title="Attestation lookups are not configured"
        >
          The backend did not query the SAS relayer for this screening run.
          Assessments contain transaction signals only.
        </InlineAlert>
      )}
      {attestationSource === "unavailable" && (
        <InlineAlert
          tone="warning"
          title="Attestation lookups were unavailable"
        >
          Every attestation lookup failed during this run. Unavailable is not
          the same as not found: no verified attestation information was
          retrieved.
        </InlineAlert>
      )}
      {attestationSource === "partial" && (
        <InlineAlert tone="warning" title="Partial attestation lookups">
          Some attestation lookups failed during this run. Those wallets are
          marked unavailable, not missing.
        </InlineAlert>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <TonePill
          tone={
            latestRun.response.assessmentMode === "complete"
              ? "primary"
              : "warning"
          }
          dot
        >
          {assessmentModeLabel(latestRun.response.assessmentMode)}
        </TonePill>
        <TonePill
          tone={
            attestationSource === "ok"
              ? "primary"
              : attestationSource === "not_configured"
                ? "neutral"
                : "warning"
          }
          dot
        >
          Attestation source:{" "}
          {attestationSource
            ? attestationSource.replace(/_/g, " ")
            : "not reported"}
        </TonePill>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Metric
          label="Verified"
          value={verifiedCount}
          hint="Accepted SAS attestations with trust data"
        />
        <Metric
          label="Not found"
          value={notFoundCount}
          hint="No attestation exists — not a risk signal"
        />
        <Metric
          label="Lookup unavailable"
          value={unavailableCount}
          hint="Relayer lookup failed — not the same as missing"
        />
        <Metric
          label="Not queried"
          value={notQueriedCount}
          hint="No attestation lookup performed for this wallet"
        />
      </div>

      {assessments.length === 0 ? (
        <Panel>
          <Empty
            icon={BadgeCheck}
            title="No assessments returned"
            description="The screening response did not include any wallet assessments."
          />
        </Panel>
      ) : (
        <section
          aria-labelledby="attestation-records-heading"
          className="flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="attestation-records-heading"
                className="text-base font-semibold tracking-tight"
              >
                Attestation evidence by wallet
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {queried.length} of {assessments.length} wallets had an
                attestation lookup in this run.
              </p>
            </div>
          </div>

          {queried.length === 0 ? (
            <Panel>
              <Empty
                icon={BadgeCheck}
                title="No attestation lookups in this run"
                description="No attestation evidence was attached to these assessments. When the backend relayer is configured, verified attestations appear here with issuer, expiry, and PDA details."
              />
            </Panel>
          ) : (
            <div className="flex flex-col gap-4">
              {assessments.map((assessment) => (
                <AttestationCard
                  key={assessment.address}
                  assessment={assessment}
                  attestation={assessment.attestation ?? null}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <Panel
        title="Reading attestation statuses"
        description="Only a verified attestation carries trust data. Every other status is non-evidence and is never used as a risk signal."
      >
        <ul className="grid gap-3 sm:grid-cols-2">
          {STATUS_LEGEND.map((item) => (
            <li
              key={item.status}
              className="flex flex-col gap-2 rounded-lg border border-border bg-background/40 p-3.5"
            >
              <AttestationStatusBadge
                status={item.status}
                verified={item.verified}
              />
              <p className="text-[11px] leading-4 text-muted-foreground">
                {attestationStatusDescription(item.status)}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11px] leading-4 text-muted-foreground">
          Additional relayer statuses such as invalid owner, credential, schema,
          nonce, or data are shown verbatim and treated as non-evidence.
          Attestation lookups are read-only; screening never issues
          attestations.
        </p>
      </Panel>
    </div>
  );
}
