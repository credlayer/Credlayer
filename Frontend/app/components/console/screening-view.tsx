"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  ChevronDown,
  FileJson,
  LoaderCircle,
  ScanSearch,
  Waypoints,
} from "lucide-react";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import { runScreening, toClientIssue } from "../../lib/console/client";
import { downloadJson, safeFilenamePart } from "../../lib/console/download";
import {
  assessmentModeLabel,
  formatDateTime,
  normalizeRiskLevel,
  shortAddress,
  sourceStateLabel,
  sourceStateTone,
} from "../../lib/console/format";
import { useScreeningSession } from "../../lib/console/screening-context";
import type {
  ApiIssue,
  RiskLevel,
  ScreenRequest,
  Tone,
  WalletAssessment,
} from "../../lib/console/types";
import {
  DEFAULT_THRESHOLDS,
  EMPTY_SCREENING_FORM,
  MAX_SCREEN_WALLETS,
  buildThresholds,
  parseAddressList,
  type ScreeningFormValues,
} from "../../lib/console/validation";
import { AssessmentCard } from "./assessment-card";
import { RiskDistribution } from "./risk-distribution";
import {
  Field,
  InlineAlert,
  Metric,
  PageHeader,
  Panel,
  TonePill,
  inputClassName,
  textareaClassName,
} from "./ui";

const thresholdFields: {
  key: keyof ScreeningFormValues;
  label: string;
  placeholder: number;
  min: number;
  max: number;
}[] = [
  {
    key: "mediumRiskThreshold",
    label: "Medium-risk threshold",
    placeholder: DEFAULT_THRESHOLDS.mediumRiskThreshold,
    min: 0,
    max: 100,
  },
  {
    key: "highRiskThreshold",
    label: "High-risk threshold",
    placeholder: DEFAULT_THRESHOLDS.highRiskThreshold,
    min: 0,
    max: 100,
  },
  {
    key: "syncWalletCount",
    label: "Sync wallet count",
    placeholder: DEFAULT_THRESHOLDS.syncWalletCount,
    min: 2,
    max: 100,
  },
  {
    key: "repeatedBehaviorMin",
    label: "Repeated behavior minimum",
    placeholder: DEFAULT_THRESHOLDS.repeatedBehaviorMin,
    min: 2,
    max: 100,
  },
  {
    key: "fanThreshold",
    label: "Fan-in / fan-out threshold",
    placeholder: DEFAULT_THRESHOLDS.fanThreshold,
    min: 2,
    max: 100,
  },
  {
    key: "lowHistoryTransactions",
    label: "Low-history transaction count",
    placeholder: DEFAULT_THRESHOLDS.lowHistoryTransactions,
    min: 0,
    max: 1000,
  },
  {
    key: "fundingWindowSeconds",
    label: "Funding window (seconds)",
    placeholder: DEFAULT_THRESHOLDS.fundingWindowSeconds,
    min: 1,
    max: 604800,
  },
  {
    key: "syncWindowSeconds",
    label: "Sync window (seconds)",
    placeholder: DEFAULT_THRESHOLDS.syncWindowSeconds,
    min: 1,
    max: 3600,
  },
  {
    key: "freshnessWindowSeconds",
    label: "Freshness window (seconds)",
    placeholder: DEFAULT_THRESHOLDS.freshnessWindowSeconds,
    min: 1,
    max: 2592000,
  },
];

type RiskFilter = "all" | RiskLevel;
const RISK_RANK: Record<RiskLevel, number> = {
  high: 0,
  medium: 1,
  unknown: 2,
  low: 3,
};

function screeningErrorPresentation(issue: ApiIssue): {
  tone: Tone;
  title: string;
  body: string;
} {
  switch (issue.code) {
    case "SCORING_UNAVAILABLE":
      return {
        tone: "danger",
        title: "Screening unavailable — this is not a low-risk result",
        body: `${issue.message} Treat a failed data fetch as a screening failure: retry, or defer the review.`,
      };
    case "SCREENING_NOT_CONFIGURED":
      return {
        tone: "warning",
        title: "Screening key not configured",
        body: issue.message,
      };
    case "SCREENING_AUTH_FAILED":
      return {
        tone: "danger",
        title: "Screening key rejected by the backend",
        body: `${issue.message} This is a server configuration issue, not a problem with the wallet list.`,
      };
    case "BACKEND_DATABASE_UNAVAILABLE":
      return {
        tone: "warning",
        title: "Backend database unavailable",
        body: issue.message,
      };
    case "BACKEND_TIMEOUT":
    case "REQUEST_TIMEOUT":
      return {
        tone: "warning",
        title: "Screening request timed out",
        body: `${issue.message} The cohort may still be processing. Retry with a smaller list if this repeats.`,
      };
    case "VALIDATION_ERROR":
      return {
        tone: "danger",
        title: "Check the wallet list and thresholds",
        body: issue.message,
      };
    default:
      return {
        tone: "danger",
        title: "Screening failed",
        body: issue.message,
      };
  }
}

export function ScreeningView() {
  const { latestRun, recordRun, deleteRun } = useScreeningSession();

  const [walletInput, setWalletInput] = useState("");
  const [values, setValues] =
    useState<ScreeningFormValues>(EMPTY_SCREENING_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ApiIssue | null>(null);
  const [filter, setFilter] = useState<RiskFilter>("all");

  const parsed = useMemo(() => parseAddressList(walletInput), [walletInput]);
  const thresholdResult = useMemo(() => buildThresholds(values), [values]);

  const tooManyWallets = parsed.addresses.length > MAX_SCREEN_WALLETS;
  const canSubmit =
    !submitting &&
    parsed.addresses.length > 0 &&
    parsed.invalid.length === 0 &&
    !tooManyWallets &&
    thresholdResult.errors.length === 0;

  const assessments = useMemo<WalletAssessment[]>(() => {
    if (!latestRun) return [];
    return [...latestRun.response.assessments].sort((left, right) => {
      const leftRank = RISK_RANK[normalizeRiskLevel(left.riskLevel)];
      const rightRank = RISK_RANK[normalizeRiskLevel(right.riskLevel)];
      if (leftRank !== rightRank) return leftRank - rightRank;
      return (right.riskScore ?? -1) - (left.riskScore ?? -1);
    });
  }, [latestRun]);

  const filteredAssessments = useMemo(
    () =>
      filter === "all"
        ? assessments
        : assessments.filter(
            (assessment) => normalizeRiskLevel(assessment.riskLevel) === filter
          ),
    [assessments, filter]
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    const request: ScreenRequest = {
      wallets: parsed.addresses,
      ...(thresholdResult.thresholds
        ? { thresholds: thresholdResult.thresholds }
        : {}),
    };

    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await runScreening(request);
      await recordRun(request, response);
      setFilter("all");
      toast.success(
        `Screened ${response.summary.walletsScreened} wallet${response.summary.walletsScreened === 1 ? "" : "s"}`
      );
    } catch (error) {
      setSubmitError(toClientIssue(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportJson = () => {
    if (!latestRun) return;
    const stamp = safeFilenamePart(latestRun.ranAt.replace(/[:.]/g, "-"));
    downloadJson(`screening-${stamp || "run"}.json`, {
      ranAt: latestRun.ranAt,
      request: latestRun.request,
      response: latestRun.response,
    });
  };

  const summary = latestRun?.response.summary;
  const sources = latestRun?.response.sources;
  const clusters = latestRun?.response.clusters ?? [];
  const errorPresentation = submitError
    ? screeningErrorPresentation(submitError)
    : null;

  const filterOptions: { value: RiskFilter; label: string; count: number }[] =
    summary
      ? [
          { value: "all", label: "All", count: summary.walletsScreened },
          { value: "high", label: "High", count: summary.highRisk },
          { value: "medium", label: "Medium", count: summary.mediumRisk },
          { value: "low", label: "Low", count: summary.lowRisk },
          {
            value: "unknown",
            label: "Unknown",
            count: summary.unknownRisk ?? 0,
          },
        ]
      : [];

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader
        eyebrow="Wallet screening"
        title="Screen a Solana wallet cohort"
        description="Submit individual wallets or a bulk list. CredLayer returns advisory risk assessments with confidence, evidence, data coverage, and limitations. It never bans or rejects a wallet."
      />

      <Panel
        title="Cohort screening request"
        description="1–100 Solana wallets per request. Addresses are validated here and again by the backend."
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <Field
            label="Wallet addresses"
            htmlFor="screening-wallets"
            hint="One address per line or comma separated. Duplicates are removed before screening."
          >
            <textarea
              id="screening-wallets"
              value={walletInput}
              onChange={(event) => setWalletInput(event.target.value)}
              rows={8}
              spellCheck={false}
              autoComplete="off"
              placeholder="Enter Solana wallet addresses"
              className={textareaClassName}
            />
          </Field>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
            <span className="text-muted-foreground">
              {parsed.addresses.length} valid unique
            </span>
            <span
              className={
                parsed.invalid.length > 0
                  ? "text-destructive"
                  : "text-muted-foreground"
              }
            >
              {parsed.invalid.length} invalid
            </span>
            <span className="text-muted-foreground">
              {parsed.duplicates} duplicate
            </span>
            {tooManyWallets && (
              <span className="text-destructive">
                Maximum {MAX_SCREEN_WALLETS} wallets per request
              </span>
            )}
            {parsed.invalid.length > 0 && (
              <span
                className="font-mono text-destructive"
                title={parsed.invalid.join(", ")}
              >
                first invalid: {shortAddress(parsed.invalid[0], 6, 6)}
              </span>
            )}
          </div>

          <details className="rounded-lg border border-border bg-background/40">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <span>Advanced thresholds</span>
              <span className="flex items-center gap-2 text-[11px] font-normal text-muted-foreground">
                Optional · backend defaults apply
                <ChevronDown className="size-4" aria-hidden="true" />
              </span>
            </summary>
            <div className="grid gap-4 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field
                label="Campaign start"
                htmlFor="threshold-campaignStartedAt"
                hint="Needed by the campaign-freshness rule. Sent to the API as a UTC ISO timestamp."
              >
                <input
                  id="threshold-campaignStartedAt"
                  type="datetime-local"
                  value={values.campaignStartedAt}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      campaignStartedAt: event.target.value,
                    }))
                  }
                  className={inputClassName}
                />
              </Field>
              {thresholdFields.map((field) => (
                <Field
                  key={field.key}
                  label={field.label}
                  htmlFor={`threshold-${field.key}`}
                  hint={`Default ${field.placeholder} · range ${field.min}–${field.max}`}
                >
                  <input
                    id={`threshold-${field.key}`}
                    type="number"
                    inputMode="numeric"
                    min={field.min}
                    max={field.max}
                    step={1}
                    placeholder={String(field.placeholder)}
                    value={values[field.key]}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))
                    }
                    className={inputClassName}
                  />
                </Field>
              ))}
            </div>
            {thresholdResult.errors.length > 0 && (
              <div className="px-4 pb-4">
                <InlineAlert tone="danger" title="Check threshold values">
                  <ul className="list-disc space-y-1 pl-4">
                    {thresholdResult.errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                </InlineAlert>
              </div>
            )}
            <p className="px-4 pb-4 text-[11px] leading-4 text-muted-foreground">
              Signal weights stay at backend defaults here. Custom weights can
              be sent directly to the API with the{" "}
              <code className="font-mono">weights</code> object.
            </p>
          </details>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!canSubmit}>
              {submitting ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ScanSearch className="size-4" aria-hidden="true" />
              )}
              {submitting
                ? "Screening wallets…"
                : `Screen ${parsed.addresses.length || ""} wallet${parsed.addresses.length === 1 ? "" : "s"}`.trim()}
            </Button>
            <Button
              variant="outline"
              onClick={() => setWalletInput("")}
              disabled={submitting || walletInput.length === 0}
            >
              Clear input
            </Button>
            <p className="text-[11px] leading-4 text-muted-foreground">
              Advisory only — results support human review and never decide
              allocations.
            </p>
          </div>

          {submitError && errorPresentation && (
            <InlineAlert
              tone={errorPresentation.tone}
              title={errorPresentation.title}
            >
              {errorPresentation.body}
            </InlineAlert>
          )}
        </form>
      </Panel>

      {latestRun && summary ? (
        <section
          aria-labelledby="screening-results-heading"
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
                Results
              </p>
              <h2
                id="screening-results-heading"
                className="mt-1.5 text-xl font-semibold tracking-tight sm:text-2xl"
              >
                Assessment results
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Run at {formatDateTime(latestRun.ranAt)} ·{" "}
                {latestRun.request.wallets.length} wallets submitted · saved in
                owner-scoped history
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleExportJson}>
                <FileJson className="size-3.5" aria-hidden="true" />
                Export JSON
              </Button>
              <Button href="/app/clusters" variant="outline" size="sm">
                <Waypoints className="size-3.5" aria-hidden="true" />
                Clusters ({clusters.length})
              </Button>
              <Button href="/app/attestations" variant="outline" size="sm">
                <BadgeCheck className="size-3.5" aria-hidden="true" />
                Attestations
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void deleteRun(latestRun.id)
                    .then(() => {
                      setFilter("all");
                      setSubmitError(null);
                    })
                    .catch((issue: unknown) =>
                      toast.error(toClientIssue(issue).message)
                    );
                }}
              >
                Delete run
              </Button>
            </div>
          </div>

          {latestRun.response.assessmentMode === "partial_attestation_only" && (
            <InlineAlert
              tone="warning"
              title="Partial assessment — attestation only"
            >
              Solana transaction data was unavailable for this run. Only
              verified SAS attestations were used; no cohort analysis (shared
              funding, synchronized activity) was performed. Wallets without a
              verified attestation are reported as unknown, not high risk.
            </InlineAlert>
          )}
          {latestRun.response.assessmentMode === "partial" && (
            <InlineAlert tone="warning" title="Partial transaction coverage">
              Some wallet RPC lookups failed. Those wallets remain unknown and
              were excluded from evidence-based scoring; review the per-wallet
              limitations before acting on this cohort.
            </InlineAlert>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <TonePill
              tone={
                latestRun.response.assessmentMode === "complete"
                  ? "primary"
                  : "warning"
              }
              dot
            >
              {assessmentModeLabel(latestRun.response.assessmentMode)}
            </TonePill>
            {sources && (
              <>
                <TonePill tone={sourceStateTone(sources.transactions)} dot>
                  Transactions: {sourceStateLabel(sources.transactions)}
                </TonePill>
                <TonePill tone={sourceStateTone(sources.attestations)} dot>
                  Attestations: {sourceStateLabel(sources.attestations)}
                </TonePill>
              </>
            )}
          </div>

          <div className="grid gap-4 grid-cols-2 lg:grid-cols-7">
            <Metric
              label="Wallets screened"
              value={summary.walletsScreened}
              hint="After duplicate removal"
            />
            <Metric
              label="High risk"
              value={summary.highRisk}
              hint="At or above the high threshold"
            />
            <Metric
              label="Medium risk"
              value={summary.mediumRisk}
              hint="At or above the medium threshold"
            />
            <Metric
              label="Low risk"
              value={summary.lowRisk}
              hint="Below the medium threshold"
            />
            <Metric
              label="Unknown"
              value={summary.unknownRisk ?? 0}
              hint="No transaction evidence or attestation"
            />
            <Metric
              label="Funding unresolved"
              value={summary.unresolvedWallets ?? 0}
              hint="Incomplete funding history is unknown, not low risk"
            />
            <Metric
              label="Clusters flagged"
              value={summary.clustersFlagged}
              hint="Wallets connected by shared signals"
            />
          </div>

          <Panel
            title="Risk distribution"
            description="Counts reported by the backend summary for this run."
          >
            <RiskDistribution summary={summary} />
          </Panel>

          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-semibold tracking-tight">
                Wallet assessments
              </h3>
              <div
                role="group"
                aria-label="Filter assessments by risk level"
                className="flex flex-wrap items-center gap-1.5"
              >
                {filterOptions.map((option) => {
                  const active = filter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(option.value)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${
                        active
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border bg-card/60 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option.label}
                      <span className="font-mono text-[10px] tabular-nums">
                        {option.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredAssessments.length === 0 ? (
              <Empty
                icon={ScanSearch}
                title="No assessments match this filter"
                description="Choose another risk level to see the assessments returned for this run."
              />
            ) : (
              <div className="flex flex-col gap-4">
                {filteredAssessments.map((assessment) => (
                  <AssessmentCard
                    key={assessment.address}
                    assessment={assessment}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <Panel>
          <Empty
            icon={ScanSearch}
            title="No screening results yet"
            description="Submit a wallet cohort above to save per-wallet risk assessments, factors, and evidence to your owner-scoped screening history."
          />
        </Panel>
      )}
    </div>
  );
}
