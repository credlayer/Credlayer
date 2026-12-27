"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BadgeCheck,
  BookText,
  Code2,
  Flag,
  KeyRound,
  LayoutDashboard,
  Menu,
  ScanSearch,
  Terminal,
  Waypoints,
  X,
  type LucideIcon,
} from "lucide-react";
import { Brand } from "../layout/brand";
import { ThemeToggle } from "../ui/theme-toggle";
import { ConsoleAccountButton } from "./console-account-button";
import { useConsoleStatus } from "../../lib/console/client";
import { TONE_DOT_CLASSES } from "../../lib/console/format";
import type { BackendStatusSnapshot, Tone } from "../../lib/console/types";
import { TonePill } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

const operationsNav: NavItem[] = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/app/campaigns", label: "Campaigns", icon: Flag },
  { href: "/app/screening", label: "Wallet screening", icon: ScanSearch },
  { href: "/app/clusters", label: "Cluster analysis", icon: Waypoints },
  { href: "/app/attestations", label: "Attestations", icon: BadgeCheck },
];

const developerNav: NavItem[] = [
  { href: "/developers", label: "Developer dashboard", icon: Terminal, exact: true },
  { href: "/developers/api-keys", label: "API keys", icon: KeyRound },
  { href: "/developers/docs", label: "API reference", icon: BookText },
  { href: "/developers/sdk", label: "SDK integration", icon: Code2 },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function BackendStatusPill({
  status,
}: {
  status: BackendStatusSnapshot | undefined;
}) {
  if (!status) return <TonePill tone="neutral">Checking API</TonePill>;
  if (!status.backend.reachable) {
    return (
      <TonePill tone="danger" dot>
        API unreachable
      </TonePill>
    );
  }
  if (!status.backend.ready) {
    return (
      <TonePill tone="warning" dot>
        API degraded
      </TonePill>
    );
  }
  return (
    <TonePill tone="primary" dot>
      API ready
    </TonePill>
  );
}

function StatusRow({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: Tone;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-foreground">
        <span
          className={`size-1.5 rounded-full ${TONE_DOT_CLASSES[tone]}`}
          aria-hidden="true"
        />
        {value}
      </dd>
    </div>
  );
}

function SidebarBody({
  pathname,
  status,
  onNavigate,
}: {
  pathname: string;
  status: BackendStatusSnapshot | undefined;
  onNavigate?: () => void;
}) {
  const isDeveloper = pathname.startsWith("/developers");
  const checks = status?.backend.checks;
  const dbState = checks?.database ?? "unknown";
  const solanaState = checks?.solana_data_source ?? "unknown";
  const screeningState = status
    ? status.screening.configured
      ? "configured"
      : "not configured"
    : "…";

  return (
    <>
      <div className="flex items-center justify-between px-5 py-5">
        <Brand />
      </div>

      <nav
        aria-label="Console navigation"
        className="flex-1 overflow-y-auto px-3 pb-4"
      >
        <p className="px-2 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          {isDeveloper ? "Developer" : "Launchpad console"}
        </p>
        <div className="flex flex-col gap-1">
          {(isDeveloper ? developerNav : operationsNav).map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
                  active
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>

        <p className="mt-6 px-2 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          {isDeveloper ? "Console" : "Developer"}
        </p>
        <div className="flex flex-col gap-1">
          {(isDeveloper ? operationsNav : developerNav).map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-border px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Data sources
          </span>
          <BackendStatusPill status={status} />
        </div>
        <dl className="mt-3 space-y-1.5 text-[11px]">
          <StatusRow
            label="Database"
            value={dbState}
            tone={
              dbState === "ok"
                ? "primary"
                : dbState === "unknown"
                  ? "neutral"
                  : "danger"
            }
          />
          <StatusRow
            label="Solana source"
            value={solanaState === "configured" ? "configured" : solanaState}
            tone={
              solanaState === "configured"
                ? "primary"
                : solanaState === "unknown"
                  ? "neutral"
                  : "warning"
            }
          />
          <StatusRow
              label="Integration key"
            value={screeningState}
            tone={
              screeningState === "configured"
                ? "primary"
                : screeningState === "…"
                  ? "neutral"
                  : "warning"
            }
          />
        </dl>
      </div>
    </>
  );
}

export function ConsoleShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data: status } = useConsoleStatus();

  const isDeveloper = pathname.startsWith("/developers");
  const currentItem = (isDeveloper ? developerNav : operationsNav).find((item) =>
    isActive(pathname, item),
  );

  return (
    <div className="min-h-screen bg-background text-foreground lg:flex">
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col border-r border-border bg-card/60">
        <SidebarBody pathname={pathname} status={status} />
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              aria-controls="console-mobile-nav"
              aria-expanded={mobileOpen}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition hover:text-foreground lg:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                {isDeveloper ? "Developer console" : "Launchpad operations"}
              </p>
              <p className="truncate text-sm font-semibold">
                {currentItem?.label ?? "CredLayer"}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <span className="hidden sm:inline-flex">
                <BackendStatusPill status={status} />
              </span>
              <ThemeToggle />
              <ConsoleAccountButton />
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
          {children}
        </main>

        <footer className="border-t border-border px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-8">
          CredLayer assessments are advisory. The launchpad operator makes the
          final allocation decision.
        </footer>
      </div>

      {mobileOpen && (
        <div
          id="console-mobile-nav"
          className="fixed inset-0 z-50 lg:hidden"
        >
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-accent hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            <SidebarBody
              pathname={pathname}
              status={status}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
