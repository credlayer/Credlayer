import {
  evidenceKindLabel,
  formatScore,
  humanizeSignal,
  parseEvidenceRef,
  shortAddress,
} from "../../lib/console/format";
import type { EvidenceFactor } from "../../lib/console/types";
import { TonePill } from "./ui";

export function EvidenceRefChip({ reference }: { reference: string }) {
  const { kind, value } = parseEvidenceRef(reference);
  const display =
    kind === "wallet" ? shortAddress(value, 5, 5) : shortAddress(value, 7, 5);
  return (
    <span
      title={reference}
      className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-card/70 px-1.5 py-0.5 font-mono text-[10px] leading-4 text-muted-foreground"
    >
      <span className="uppercase text-primary">{evidenceKindLabel(kind)}</span>
      <span className="truncate">{display}</span>
    </span>
  );
}

export function EvidenceList({
  references,
  className = "",
}: {
  references: string[];
  className?: string;
}) {
  if (references.length === 0) return null;
  return (
    <ul
      className={`flex flex-wrap gap-1.5 ${className}`}
      aria-label="Evidence references"
    >
      {references.map((reference, index) => (
        <li key={`${reference}-${index}`} className="max-w-full">
          <EvidenceRefChip reference={reference} />
        </li>
      ))}
    </ul>
  );
}

export function FactorCard({ factor }: { factor: EvidenceFactor }) {
  return (
    <div className="rounded-lg border border-border bg-background/40 p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold">{humanizeSignal(factor.name)}</p>
        <TonePill tone="neutral">+{formatScore(factor.weight)} weight</TonePill>
      </div>
      <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
        {factor.description}
      </p>
      {factor.evidence && factor.evidence.length > 0 && (
        <EvidenceList references={factor.evidence} className="mt-2.5" />
      )}
    </div>
  );
}
