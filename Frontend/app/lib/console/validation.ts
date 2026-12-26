import { PublicKey } from "@solana/web3.js";
import type { ScreenRequest, SignalThresholds } from "./types";

export const MAX_SCREEN_WALLETS = 100;
export const MAX_IMPORT_WALLETS = 1000;

export const REVIEW_DECISIONS = [
  { value: "approve", label: "Approve" },
  { value: "flag", label: "Flag for review" },
  { value: "exclude_pending_review", label: "Exclude pending review" },
  { value: "unknown", label: "Mark as unknown" },
] as const;

export type ScreeningFormValues = {
  campaignStartedAt: string;
  mediumRiskThreshold: string;
  highRiskThreshold: string;
  syncWalletCount: string;
  repeatedBehaviorMin: string;
  fanThreshold: string;
  lowHistoryTransactions: string;
  fundingWindowSeconds: string;
  syncWindowSeconds: string;
  freshnessWindowSeconds: string;
};

export const EMPTY_SCREENING_FORM: ScreeningFormValues = {
  campaignStartedAt: "",
  mediumRiskThreshold: "",
  highRiskThreshold: "",
  syncWalletCount: "",
  repeatedBehaviorMin: "",
  fanThreshold: "",
  lowHistoryTransactions: "",
  fundingWindowSeconds: "",
  syncWindowSeconds: "",
  freshnessWindowSeconds: "",
};

export const DEFAULT_THRESHOLDS = {
  mediumRiskThreshold: 30,
  highRiskThreshold: 60,
  syncWalletCount: 3,
  repeatedBehaviorMin: 3,
  fanThreshold: 3,
  lowHistoryTransactions: 5,
  fundingWindowSeconds: 3600,
  syncWindowSeconds: 30,
  freshnessWindowSeconds: 86400,
};

const THRESHOLD_RANGES = {
  mediumRiskThreshold: [0, 100],
  highRiskThreshold: [0, 100],
  syncWalletCount: [2, 100],
  repeatedBehaviorMin: [2, 100],
  fanThreshold: [2, 100],
  lowHistoryTransactions: [0, 1000],
  fundingWindowSeconds: [1, 604800],
  syncWindowSeconds: [1, 3600],
  freshnessWindowSeconds: [1, 2592000],
} as const;

export function isSolanaAddress(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) {
    return false;
  }
  try {
    return new PublicKey(value).toBase58() === value;
  } catch {
    return false;
  }
}

export function parseAddressList(input: string): {
  addresses: string[];
  invalid: string[];
  duplicates: number;
} {
  const tokens = input.split(/[\s,;]+/).filter(Boolean);
  const addresses: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const token of tokens) {
    if (!isSolanaAddress(token)) {
      invalid.push(token);
    } else if (!seen.has(token)) {
      seen.add(token);
      addresses.push(token);
    } else {
      duplicates += 1;
    }
  }

  return { addresses, invalid, duplicates };
}

export function buildThresholds(values: ScreeningFormValues): {
  thresholds?: SignalThresholds;
  errors: string[];
} {
  const errors: string[] = [];
  const thresholds: SignalThresholds = {};

  for (const key of Object.keys(THRESHOLD_RANGES) as Array<
    keyof typeof THRESHOLD_RANGES
  >) {
    const raw = values[key];
    if (raw.trim() === "") continue;

    const value = Number(raw);
    const [minimum, maximum] = THRESHOLD_RANGES[key];
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
      errors.push(`${key} must be an integer from ${minimum} to ${maximum}.`);
      continue;
    }
    thresholds[key] = value;
  }

  if (
    thresholds.mediumRiskThreshold !== undefined &&
    thresholds.highRiskThreshold !== undefined &&
    thresholds.mediumRiskThreshold >= thresholds.highRiskThreshold
  ) {
    errors.push(
      "High-risk threshold must be greater than medium-risk threshold."
    );
  }

  if (values.campaignStartedAt) {
    const date = new Date(values.campaignStartedAt);
    if (Number.isNaN(date.getTime())) {
      errors.push("Campaign start must be a valid date and time.");
    } else {
      thresholds.campaignStartedAt = date.toISOString();
    }
  }

  return {
    thresholds: Object.keys(thresholds).length > 0 ? thresholds : undefined,
    errors,
  };
}

export function validateScreenPayload(
  body: unknown
): { ok: true; value: ScreenRequest } | { ok: false; message: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Request body must be a JSON object." };
  }

  const record = body as Record<string, unknown>;
  if (
    !Array.isArray(record.wallets) ||
    record.wallets.length < 1 ||
    record.wallets.length > MAX_SCREEN_WALLETS ||
    !record.wallets.every(isSolanaAddress)
  ) {
    return {
      ok: false,
      message: `Provide between 1 and ${MAX_SCREEN_WALLETS} valid Solana wallet addresses.`,
    };
  }

  if (
    record.thresholds !== undefined &&
    (typeof record.thresholds !== "object" ||
      record.thresholds === null ||
      Array.isArray(record.thresholds))
  ) {
    return { ok: false, message: "Thresholds must be a JSON object." };
  }

  return {
    ok: true,
    value: {
      wallets: [...new Set(record.wallets)],
      ...(record.thresholds
        ? { thresholds: record.thresholds as SignalThresholds }
        : {}),
    },
  };
}
