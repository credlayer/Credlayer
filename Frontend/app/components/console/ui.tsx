"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, Info, TriangleAlert } from "lucide-react";
import {
  TONE_CLASSES,
  TONE_DOT_CLASSES,
  TONE_TEXT_CLASSES,
  attestationStatusLabel,
  attestationTone,
  campaignStatusLabel,
  campaignStatusTone,
  riskLabel,
  riskTone,
} from "../../lib/console/format";
import type { Tone } from "../../lib/console/types";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">
          {eyebrow}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground text-pretty">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  const hasHeader = Boolean(title || description || actions);
  return (
    <section
      className={`rounded-xl border border-border bg-card/70 shadow-card ${className}`}
    >
      {hasHeader && (
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
            )}
            {description && (
              <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      )}
      <div className={`px-5 py-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-card/70 p-4 shadow-card">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-3 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
        {value}
      </p>
      {hint && (
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function TonePill({
  tone = "neutral",
  children,
  dot = false,
  className = "",
}: {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && (
        <span
          className={`size-1.5 rounded-full ${TONE_DOT_CLASSES[tone]}`}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

export function RiskBadge({ level }: { level: string }) {
  return <TonePill tone={riskTone(level)}>{riskLabel(level)}</TonePill>;
}

export function CampaignStatusBadge({ status }: { status: string }) {
  return (
    <TonePill tone={campaignStatusTone(status)} dot>
      {campaignStatusLabel(status)}
    </TonePill>
  );
}

export function AttestationStatusBadge({
  status,
  verified,
}: {
  status: string;
  verified: boolean;
}) {
  return (
    <TonePill tone={attestationTone(status, verified)} dot={verified}>
      {attestationStatusLabel(status)}
    </TonePill>
  );
}

const ALERT_TONE_STYLES: Record<Tone, string> = {
  primary: "border-primary/30 bg-primary/5",
  warning: "border-amber-500/30 bg-amber-500/5",
  danger: "border-destructive/35 bg-destructive/5",
  neutral: "border-border bg-muted/40",
};

export function InlineAlert({
  tone = "neutral",
  title,
  children,
  action,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const Icon = tone === "danger" || tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-start sm:justify-between ${ALERT_TONE_STYLES[tone]}`}
    >
      <div className="flex min-w-0 gap-3">
        <Icon
          className={`mt-0.5 size-4 shrink-0 ${TONE_TEXT_CLASSES[tone]}`}
          aria-hidden="true"
        />
        <div className="min-w-0">
          {title && <p className="text-sm font-semibold">{title}</p>}
          {children && (
            <div className="mt-1 text-xs leading-5 text-muted-foreground">
              {children}
            </div>
          )}
        </div>
      </div>
      {action && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {action}
        </div>
      )}
    </div>
  );
}

export function CopyButton({
  value,
  label = "Copy value",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable (insecure origin or denied permission).
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-background/60 text-muted-foreground transition hover:border-primary/40 hover:text-primary"
    >
      {copied ? (
        <Check className="size-3.5 text-primary" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </button>
  );
}

export function Meter({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  const safeValue = Number.isFinite(value) ? value : 0;
  const percent = Math.max(0, Math.min(100, Math.round(safeValue * 100)));
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-muted-foreground">{percent}%</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${percent}%` }}
        />
      </div>
      {hint && (
        <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-xs font-medium">
        {label}
      </label>
      {hint && (
        <p
          id={`${htmlFor}-hint`}
          className="mt-1 text-[11px] leading-4 text-muted-foreground"
        >
          {hint}
        </p>
      )}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export const inputClassName =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/70 transition focus:border-primary/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30";

export const textareaClassName = `${inputClassName} min-h-28 resize-y font-mono text-xs leading-5`;
