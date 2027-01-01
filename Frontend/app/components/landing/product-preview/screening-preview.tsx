"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { RiskBadge, TonePill } from "../../console/ui";
import { formatPercent, formatScore } from "../../../lib/console/format";
import {
  SAMPLE_FUNDING_STATUS_LABEL,
  SAMPLE_WALLETS,
  SAMPLE_WALLET_BY_ID,
  SCREENING_SCAN_STEPS,
  type SampleWallet,
} from "./sample-data";
import { SampleFactorRow } from "./preview-ui";

function ScreeningRun({
  wallet,
  reducedMotion,
}: {
  wallet: SampleWallet;
  reducedMotion: boolean;
}) {
  const [phase, setPhase] = useState<"scanning" | "complete">("scanning");
  const [scanStep, setScanStep] = useState(0);
  const [displayScore, setDisplayScore] = useState(0);
  const [visibleFactors, setVisibleFactors] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;

    let cancelled = false;
    const timers: number[] = [];
    let frame = 0;

    SCREENING_SCAN_STEPS.forEach((_, index) => {
      if (index === 0) return;
      timers.push(window.setTimeout(() => setScanStep(index), index * 340));
    });

    const scanDoneAt = SCREENING_SCAN_STEPS.length * 340 + 120;
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setPhase("complete");

        const startedAt = performance.now();
        const duration = 620;
        const tick = (now: number) => {
          if (cancelled) return;
          const progress = Math.min(1, (now - startedAt) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplayScore(Math.round(wallet.riskScore * eased));
          if (progress < 1) {
            frame = requestAnimationFrame(tick);
          } else {
            setDisplayScore(wallet.riskScore);
          }
        };
        frame = requestAnimationFrame(tick);

        wallet.factors.forEach((_, index) => {
          timers.push(
            window.setTimeout(
              () => setVisibleFactors(index + 1),
              220 + index * 240
            )
          );
        });
      }, scanDoneAt)
    );

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      cancelAnimationFrame(frame);
    };
  }, [wallet, reducedMotion]);

  const scanning = !reducedMotion && phase === "scanning";
  const score = reducedMotion ? wallet.riskScore : displayScore;
  const shownFactors = reducedMotion ? wallet.factors.length : visibleFactors;
  const activeStep = reducedMotion ? SCREENING_SCAN_STEPS.length - 1 : scanStep;

  if (scanning) {
    return (
      <div
        className="flex min-h-0 flex-1 flex-col justify-center gap-3 rounded-lg border border-border bg-background/40 p-4"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 text-xs font-medium">
          <LoaderCircle
            className="size-4 animate-spin text-primary"
            aria-hidden="true"
          />
          <span>{SCREENING_SCAN_STEPS[activeStep]}</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
            style={{
              width: `${((activeStep + 1) / SCREENING_SCAN_STEPS.length) * 100}%`,
            }}
          />
        </div>
        <p className="font-mono text-[10px] text-muted-foreground">
          {wallet.sampleRef} · 1 wallet submitted
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-[11px]">{wallet.sampleRef}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
            <span>Confidence {formatPercent(wallet.confidence)}</span>
            <span>Coverage {formatPercent(wallet.dataCoverage)}</span>
          </p>
        </div>
        <RiskBadge level={wallet.riskLevel} />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/40 px-2.5 py-1.5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
            Risk score
          </span>
          <span className="text-2xl font-semibold leading-none tabular-nums">
            {formatScore(score)}
          </span>
          <span className="font-mono text-[9px] text-muted-foreground">
            / 100
          </span>
        </div>
        <TonePill
          tone={wallet.fundingStatus === "unresolved" ? "warning" : "neutral"}
        >
          Funding: {SAMPLE_FUNDING_STATUS_LABEL[wallet.fundingStatus]}
        </TonePill>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Triggered signals
          </p>
          <span className="font-mono text-[9px] tabular-nums text-muted-foreground">
            {shownFactors}/{wallet.factors.length}
          </span>
        </div>
        <div className="mt-1.5 grid gap-1.5">
          {wallet.factors.slice(0, shownFactors).map((factor) => (
            <SampleFactorRow key={factor.name} factor={factor} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ScreeningPreview({
  reducedMotion,
}: {
  reducedMotion: boolean;
}) {
  const [selectedId, setSelectedId] = useState(SAMPLE_WALLETS[0].id);
  const [runToken, setRunToken] = useState(0);

  const wallet = SAMPLE_WALLET_BY_ID.get(selectedId) ?? SAMPLE_WALLETS[0];

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setRunToken((token) => token + 1);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Sample wallet
          </p>
          <Link
            href="/app/screening"
            className="inline-flex items-center gap-1 text-[10px] font-medium text-primary transition-opacity hover:opacity-80"
          >
            Screen your own wallet
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </div>
        <div
          className="grid grid-cols-3 gap-1.5"
          role="group"
          aria-label="Choose a sample wallet"
        >
          {SAMPLE_WALLETS.map((sample) => {
            const active = sample.id === selectedId;
            return (
              <button
                key={sample.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelect(sample.id)}
                className={`rounded-lg border px-2 py-1 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                  active
                    ? "border-primary/50 bg-primary/10"
                    : "border-border bg-background/40 hover:border-primary/30"
                }`}
              >
                <span className="block font-mono text-[8px] uppercase tracking-wider text-muted-foreground">
                  fictional
                </span>
                <span
                  className={`block truncate text-[11px] font-medium leading-4 ${
                    active ? "text-primary" : "text-foreground"
                  }`}
                >
                  {sample.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <ScreeningRun
        key={`${wallet.id}-${runToken}`}
        wallet={wallet}
        reducedMotion={reducedMotion}
      />
    </div>
  );
}
