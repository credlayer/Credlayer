import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import {
  evidenceKindLabel,
  formatScore,
  humanizeSignal,
  parseEvidenceRef,
} from "../../../lib/console/format";
import type { SampleFactor } from "./sample-data";
import { TonePill } from "../../console/ui";

export function SampleEvidenceChip({ reference }: { reference: string }) {
  const { kind, value } = parseEvidenceRef(reference);
  return (
    <span
      title={reference}
      className="inline-flex max-w-full items-center gap-1 rounded border border-border bg-card/70 px-1.5 py-0.5 font-mono text-[9px] leading-4 text-muted-foreground"
    >
      <span className="uppercase text-primary">{evidenceKindLabel(kind)}</span>
      <span className="truncate">{value}</span>
    </span>
  );
}

export function SampleFactorRow({
  factor,
  showDescription = true,
  showEvidence = false,
}: {
  factor: SampleFactor;
  showDescription?: boolean;
  showEvidence?: boolean;
}) {
  return (
    <div className="preview-rise rounded-lg border border-border bg-background/40 px-2.5 py-1.5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[11px] font-semibold leading-4">
          {humanizeSignal(factor.name)}
        </p>
        <TonePill tone="neutral" className="!shrink-0 !px-1.5 !py-0.5">
          +{formatScore(factor.weight)} weight
        </TonePill>
      </div>
      {showDescription && (
        <p className="mt-0.5 line-clamp-1 text-[10px] leading-4 text-muted-foreground md:line-clamp-2">
          {factor.description}
        </p>
      )}
      {showEvidence && factor.evidence.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {factor.evidence.slice(0, 3).map((reference) => (
            <SampleEvidenceChip key={reference} reference={reference} />
          ))}
        </div>
      )}
    </div>
  );
}

export function PreviewDeepAction({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-w-0 items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-primary"
    >
      <span className="truncate">{children}</span>
      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
    </Link>
  );
}
