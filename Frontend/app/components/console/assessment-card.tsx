import {
  attestationStatusDescription,
  formatDateTime,
  formatPercent,
  formatScore,
  shortAddress,
} from "../../lib/console/format";
import type { WalletAssessment } from "../../lib/console/types";
import { EvidenceList, FactorCard } from "./evidence";
import {
  AttestationStatusBadge,
  CopyButton,
  Meter,
  RiskBadge,
  TonePill,
} from "./ui";

export function AssessmentCard({
  assessment,
}: {
  assessment: WalletAssessment;
}) {
  const factors = assessment.factors ?? [];
  const limitations = assessment.limitations ?? [];
  const attestation = assessment.attestation ?? null;
  const fundingPath = assessment.fundingPath ?? [];
  const fundingStatus = assessment.fundingStatus ?? "unresolved";
  const fundingStatusLabel = {
    known_service: "Known service",
    funded_by_known_service: "Funded by known service",
    resolved: "Resolved",
    unresolved: "Unresolved",
  }[fundingStatus];

  return (
    <article className="rounded-xl border border-border bg-card/60">
      <header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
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
          <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
            <div className="flex gap-1">
              <dt>Risk score</dt>
              <dd className="font-mono text-foreground">
                {formatScore(assessment.riskScore)}
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Confidence</dt>
              <dd className="font-mono text-foreground">
                {formatPercent(assessment.confidence)}
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Coverage</dt>
              <dd className="font-mono text-foreground">
                {formatPercent(assessment.dataCoverage)}
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Factors</dt>
              <dd className="font-mono text-foreground">{factors.length}</dd>
            </div>
            {assessment.assessmentType === "attestation_only" && (
              <TonePill tone="warning">Attestation-only</TonePill>
            )}
            <TonePill
              tone={
                fundingStatus === "resolved" ||
                fundingStatus === "funded_by_known_service"
                  ? "neutral"
                  : "warning"
              }
            >
              Funding: {fundingStatusLabel}
              {assessment.fundingReason ? ` (${assessment.fundingReason})` : ""}
            </TonePill>
          </dl>
        </div>
        <RiskBadge level={assessment.riskLevel} />
      </header>

      <div className="grid gap-4 border-t border-border p-4 sm:grid-cols-2">
        <Meter
          label="Confidence"
          value={assessment.confidence}
          hint="Heuristic from coverage and transaction count — not a calibrated probability."
        />
        <Meter
          label="Data coverage"
          value={assessment.dataCoverage}
          hint="Share of the recent history window that was available to evaluate."
        />
      </div>

      {fundingPath.length > 0 && (
        <section className="border-t border-border px-4 py-3">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            First-incoming funding path
          </h3>
          <p className="mt-1 break-all font-mono text-[11px] text-foreground">
            {fundingPath.join(" ← ")}
          </p>
        </section>
      )}

      {factors.length > 0 && (
        <section className="border-t border-border p-4">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Triggered signals
          </h3>
          <div className="mt-3 grid gap-2.5">
            {factors.map((factor, index) => (
              <FactorCard key={`${factor.name}-${index}`} factor={factor} />
            ))}
          </div>
        </section>
      )}

      {attestation && (
        <section className="border-t border-border p-4">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            SAS attestation evidence
          </h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <AttestationStatusBadge
              status={attestation.status}
              verified={attestation.verified}
            />
            <span className="text-[11px] leading-4 text-muted-foreground">
              {attestationStatusDescription(attestation.status)}
            </span>
          </div>
          {attestation.verified && (
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-[11px] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Attested risk level</dt>
                <dd className="mt-0.5 font-mono">
                  {attestation.riskLevel ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Trust score</dt>
                <dd className="mt-0.5 font-mono">
                  {attestation.trustScore ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Issuer</dt>
                <dd
                  className="mt-0.5 font-mono"
                  title={attestation.issuer ?? undefined}
                >
                  {attestation.issuer
                    ? shortAddress(attestation.issuer, 6, 6)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Expires</dt>
                <dd className="mt-0.5 font-mono">
                  {formatDateTime(attestation.expiresAt)}
                </dd>
              </div>
            </dl>
          )}
          {attestation.attestationPda && (
            <div className="mt-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Attestation PDA
              </p>
              <div className="mt-1 flex items-center gap-2">
                <span className="break-all font-mono text-[10px] text-muted-foreground">
                  {attestation.attestationPda}
                </span>
                <CopyButton
                  value={attestation.attestationPda}
                  label="Copy attestation PDA"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {limitations.length > 0 && (
        <section className="border-t border-border p-4">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Limitations ({limitations.length})
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-4 text-muted-foreground">
            {limitations.map((limitation, index) => (
              <li key={index}>{limitation}</li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

export function AssessmentEvidencePreview({
  evidence,
}: {
  evidence?: string[] | null;
}) {
  if (!evidence || evidence.length === 0) return null;
  return <EvidenceList references={evidence} />;
}
