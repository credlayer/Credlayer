"use client";

import { Activity } from "lucide-react";

export function SecurityVisualization() {
  return (
    <div
      className="hero-console-stage relative mx-auto aspect-[1.28/1] w-full max-w-[760px]"
      aria-label="Illustrative CredLayer wallet risk review interface"
    >
      <div className="hero-orbit hero-orbit-one" />
      <div className="hero-orbit hero-orbit-two" />

      <div className="hero-console absolute left-1/2 top-1/2 w-[84%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[22px] border border-border bg-card/80 shadow-[0_35px_100px_rgba(0,0,0,0.38)] backdrop-blur-xl">
        <div className="flex h-12 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-destructive/80" />
            <span className="size-2 rounded-full bg-primary/70" />
            <span className="size-2 rounded-full bg-primary/35" />
          </div>
          <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary shadow-[0_0_12px_var(--primary)]" />
            Interface preview
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_150px] sm:gap-4 sm:p-5">
          <div className="relative min-h-[280px] overflow-hidden rounded-2xl border border-border bg-background/55 p-4 sm:min-h-[330px]">
            <div className="hero-scan absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-primary/[0.07] to-transparent" />

            <div className="relative z-[1] flex items-center justify-between">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Potential wallet relationship
                </p>
                <p className="mt-1 font-mono text-[10px] text-foreground sm:text-xs">
                  7Zs...2Kp4
                </p>
              </div>
              <span className="rounded-full border border-primary/20 bg-primary/[0.08] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wider text-primary">
                Review
              </span>
            </div>

            <div className="hero-network relative mx-auto mt-5 h-[220px] max-w-[360px] sm:h-[260px]">
              <svg
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 360 260"
                fill="none"
                aria-hidden="true"
              >
                <g
                  stroke="currentColor"
                  className="text-primary/25"
                  strokeWidth="1"
                >
                  <path d="M180 130 L82 58" />
                  <path d="M180 130 L278 58" />
                  <path d="M180 130 L62 205" />
                  <path d="M180 130 L298 205" />
                  <path d="M82 58 L278 58" strokeDasharray="4 6" />
                  <path d="M62 205 L298 205" strokeDasharray="4 6" />
                </g>
                <g
                  fill="var(--background)"
                  stroke="currentColor"
                  className="text-primary/60"
                  strokeWidth="1.5"
                >
                  <circle cx="180" cy="130" r="29" />
                  <circle cx="82" cy="58" r="18" />
                  <circle cx="278" cy="58" r="18" />
                  <circle cx="62" cy="205" r="18" />
                  <circle cx="298" cy="205" r="18" />
                </g>
                <g fill="var(--primary)">
                  <circle cx="180" cy="130" r="5" />
                  <circle cx="82" cy="58" r="4" />
                  <circle cx="278" cy="58" r="4" />
                  <circle cx="62" cy="205" r="4" />
                  <circle cx="298" cy="205" r="4" />
                </g>
              </svg>

              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                <p className="mt-2 text-[8px] font-semibold uppercase tracking-[0.14em] text-foreground">
                  Risk map
                </p>
              </div>
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-3 sm:flex sm:flex-col">
            <div className="rounded-2xl border border-border bg-background/55 p-3.5">
              <p className="text-[8px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Review state
              </p>
              <p className="mt-3 text-sm font-semibold tracking-tight text-foreground">
                Needs review
              </p>
              <p className="mt-1 text-[9px] leading-4 text-muted-foreground">
                A signal is not a verdict
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-background/55 p-3.5">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Activity className="size-3.5 text-primary" />
                <p className="text-[8px] font-semibold uppercase tracking-[0.16em]">
                  Review cues
                </p>
              </div>
              <div className="mt-3 space-y-2">
                {["Funding overlap", "Timing patterns"].map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-2 text-[9px]"
                  >
                    <span className="size-1.5 shrink-0 rounded-full bg-primary/70" />
                    <span className="text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="col-span-2 rounded-2xl border border-primary/20 bg-primary/[0.07] p-3.5 sm:mt-auto">
              <p className="text-[8px] font-semibold uppercase tracking-[0.16em] text-primary">
                Cluster status
              </p>
              <p className="mt-2 text-[10px] leading-4 text-muted-foreground">
                Evidence requires human review
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
