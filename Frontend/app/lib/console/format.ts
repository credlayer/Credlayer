import type { RiskLevel, Tone } from "./types";

export const TONE_CLASSES: Record<Tone, string> = {
  primary: "border-primary/30 bg-primary/10 text-primary",
  neutral: "border-border bg-muted text-muted-foreground",
  warning:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
};

export const TONE_DOT_CLASSES: Record<Tone, string> = {
  primary: "bg-primary",
  neutral: "bg-muted-foreground",
  warning: "bg-amber-500",
  danger: "bg-destructive",
};

export const TONE_TEXT_CLASSES: Record<Tone, string> = {
  primary: "text-primary",
  neutral: "text-muted-foreground",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-destructive",
};

export function shortAddress(
  value: string | null | undefined,
  start = 4,
  end = 4
): string {
  if (!value) return "—";
  if (value.length <= start + end + 1) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatScore(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatPercent(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

export function normalizeRiskLevel(value: unknown): RiskLevel {
  if (value === "high" || value === "medium" || value === "low") return value;
  return "unknown";
}

export function riskLabel(value: unknown): string {
  const level = normalizeRiskLevel(value);
  return level[0].toUpperCase() + level.slice(1);
}

export function riskTone(value: unknown): Tone {
  switch (normalizeRiskLevel(value)) {
    case "high":
      return "danger";
    case "medium":
      return "warning";
    case "low":
      return "primary";
    default:
      return "neutral";
  }
}

export function campaignStatusLabel(value: unknown): string {
  if (typeof value !== "string" || !value) return "Unknown";
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function campaignStatusTone(value: unknown): Tone {
  if (value === "complete" || value === "completed") return "primary";
  if (value === "unavailable" || value === "failed") return "danger";
  if (value === "not_started" || value === "not_assessed") return "neutral";
  return "warning";
}

export function reviewDecisionLabel(value: unknown): string {
  switch (value) {
    case "approve":
      return "Approved";
    case "flag":
      return "Flagged";
    case "exclude_pending_review":
      return "Excluded pending review";
    case "unknown":
      return "Unknown";
    default:
      return campaignStatusLabel(value);
  }
}

export function reviewDecisionTone(value: unknown): Tone {
  if (value === "approve") return "primary";
  if (value === "flag" || value === "exclude_pending_review") return "warning";
  return "neutral";
}

export function attestationStatusLabel(value: unknown): string {
  return campaignStatusLabel(value);
}

export function attestationStatusDescription(value: unknown): string {
  switch (value) {
    case "verified":
      return "The attestation was verified and its trust data is available.";
    case "not_found":
      return "No matching attestation was found.";
    case "expired":
      return "The attestation has expired.";
    case "unavailable":
      return "Attestation verification was unavailable.";
    case "invalid_issuer":
      return "The attestation issuer is not valid.";
    case "invalid_schema":
      return "The attestation schema is not valid.";
    default:
      return "Attestation verification did not return verified evidence.";
  }
}

export function attestationTone(value: unknown, verified = false): Tone {
  if (verified || value === "verified") return "primary";
  if (value === "unavailable") return "warning";
  if (value === "not_found") return "neutral";
  return "danger";
}

export function assessmentModeLabel(value: unknown): string {
  if (value === "partial_attestation_only") return "Attestation-only";
  if (value === "partial") return "Partial transaction coverage";
  if (value === "complete") return "Transaction analysis";
  return campaignStatusLabel(value);
}

export function sourceStateLabel(value: unknown): string {
  switch (value) {
    case "ok":
      return "Available";
    case "partial":
      return "Partially available";
    case "unavailable":
      return "Unavailable";
    case "not_configured":
    case "unconfigured":
      return "Not configured";
    default:
      return "Unknown";
  }
}

export function sourceStateTone(value: unknown): Tone {
  if (value === "ok") return "primary";
  if (
    value === "partial" ||
    value === "not_configured" ||
    value === "unconfigured"
  ) {
    return "warning";
  }
  if (value === "unavailable") return "danger";
  return "neutral";
}

export function evidenceKindLabel(value: string): string {
  return campaignStatusLabel(value);
}

export function parseEvidenceRef(reference: string): {
  kind: string;
  value: string;
} {
  const separator = reference.indexOf(":");
  if (separator < 0) return { kind: "signal", value: reference };
  return {
    kind: reference.slice(0, separator) || "signal",
    value: reference.slice(separator + 1) || reference,
  };
}

export function humanizeSignal(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
