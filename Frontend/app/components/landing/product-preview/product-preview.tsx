"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ScanSearch,
  Terminal,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import credLayerLogo from "@/app/assets/logo.jpeg";
import { ApiPreview } from "./api-preview";
import { ClustersPreview } from "./clusters-preview";
import { PreviewDeepAction } from "./preview-ui";
import { ScreeningPreview } from "./screening-preview";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const AUTO_ADVANCE_MS = 10000;

type PreviewViewId = "screening" | "clusters" | "api";

interface PreviewView {
  id: PreviewViewId;
  label: string;
  eyebrow: string;
  href: string;
  deepAction: { label: string; href: string };
  icon: LucideIcon;
}

const VIEWS: PreviewView[] = [
  {
    id: "screening",
    label: "Wallet screening",
    eyebrow: "Launchpad operations",
    href: "/app/screening",
    deepAction: { label: "Export JSON", href: "/app/screening" },
    icon: ScanSearch,
  },
  {
    id: "clusters",
    label: "Cluster review",
    eyebrow: "Launchpad operations",
    href: "/app/clusters",
    deepAction: { label: "Save review", href: "/app/campaigns" },
    icon: Waypoints,
  },
  {
    id: "api",
    label: "Launchpad API",
    eyebrow: "Developer console",
    href: "/developers/docs",
    deepAction: { label: "Create API key", href: "/developers/api-keys" },
    icon: Terminal,
  },
];

export function ProductPreview() {
  const reducedMotion = usePrefersReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [runNonce, setRunNonce] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);

  const activeView = VIEWS[activeIndex];

  useEffect(() => {
    if (!autoAdvance || reducedMotion) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((index) => (index + 1) % VIEWS.length);
      setRunNonce((value) => value + 1);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, autoAdvance, reducedMotion]);

  const stopAutoAdvance = () => {
    if (autoAdvance) setAutoAdvance(false);
  };

  const selectView = (index: number) => {
    setAutoAdvance(false);
    if (index === activeIndex) {
      setRunNonce((value) => value + 1);
    } else {
      setActiveIndex(index);
      setRunNonce((value) => value + 1);
    }
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (index + direction + VIEWS.length) % VIEWS.length;
    selectView(nextIndex);
    window.requestAnimationFrame(() => {
      document.getElementById(`preview-tab-${VIEWS[nextIndex].id}`)?.focus();
    });
  };

  return (
    <section
      aria-label="CredLayer interactive product preview"
      onPointerDownCapture={stopAutoAdvance}
      onKeyDownCapture={stopAutoAdvance}
      onFocusCapture={stopAutoAdvance}
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
    >
      <header className="flex items-center justify-between gap-3 px-3 pt-2.5 sm:px-4 sm:pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative grid size-6 shrink-0 place-items-center overflow-hidden rounded-md border border-primary/40 bg-transparent shadow-[0_0_14px_rgba(32,214,208,0.18)]">
            <Image
              src={credLayerLogo}
              alt=""
              fill
              sizes="24px"
              className="object-contain"
            />
          </span>
          <span className="font-mono text-[11px] font-bold tracking-tight">
            CredLayer
          </span>
          <span
            className="hidden h-3 w-px bg-border sm:block"
            aria-hidden="true"
          />
          <span className="hidden truncate font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:block">
            {activeView.eyebrow}
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
          <span
            className="size-1 rounded-full bg-muted-foreground/70"
            aria-hidden="true"
          />
          Sample data
        </span>
      </header>

      <div className="mt-2 border-b border-border">
        <div
          role="tablist"
          aria-label="Product preview views"
          className="flex items-center gap-1 overflow-x-auto px-2 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-3"
        >
          {VIEWS.map((view, index) => {
            const Icon = view.icon;
            const active = index === activeIndex;
            return (
              <button
                key={view.id}
                id={`preview-tab-${view.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="preview-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => selectView(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:px-2.5 sm:text-xs ${
                  active
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon
                  className="hidden size-3.5 shrink-0 sm:block"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{view.label}</span>
              </button>
            );
          })}
        </div>
        <div
          className="relative h-[2px] w-full overflow-hidden bg-border/40"
          aria-hidden="true"
        >
          {autoAdvance && !reducedMotion && (
            <div
              key={`${activeIndex}-${runNonce}`}
              className="preview-auto-progress h-full w-full origin-left bg-primary/70"
              style={{ animationDuration: `${AUTO_ADVANCE_MS}ms` }}
            />
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 px-3 py-2.5 sm:px-4 sm:py-3">
        <div
          key={`${activeView.id}-${runNonce}`}
          id="preview-panel"
          role="tabpanel"
          aria-labelledby={`preview-tab-${activeView.id}`}
          tabIndex={0}
          className="h-full min-h-0 focus-visible:outline-none"
        >
          {activeView.id === "screening" && (
            <ScreeningPreview reducedMotion={reducedMotion} />
          )}
          {activeView.id === "clusters" && (
            <ClustersPreview reducedMotion={reducedMotion} />
          )}
          {activeView.id === "api" && (
            <ApiPreview reducedMotion={reducedMotion} />
          )}
        </div>
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 sm:px-4">
        <PreviewDeepAction href={activeView.deepAction.href}>
          {activeView.deepAction.label}
        </PreviewDeepAction>
        <Link
          href={activeView.href}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground shadow-[0_8px_24px_rgba(6,182,212,0.16)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Open in CredLayer
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </footer>
    </section>
  );
}
