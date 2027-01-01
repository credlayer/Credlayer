"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  FileJson,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Button, Dialog } from "../ui";
import { Empty } from "../shared/common-components";
import { SkeletonList } from "../ui";
import {
  consoleFetch,
  importCampaignWallets,
  reviewCampaignWallet,
  runCampaignScreening,
  toClientIssue,
  useCampaign,
  useCampaignWallets,
} from "../../lib/console/client";
import { downloadJson, safeFilenamePart } from "../../lib/console/download";
import {
  campaignStatusLabel,
  formatDateTime,
  reviewDecisionLabel,
  reviewDecisionTone,
  shortAddress,
} from "../../lib/console/format";
import {
  parseAddressList,
  REVIEW_DECISIONS,
  MAX_IMPORT_WALLETS,
} from "../../lib/console/validation";
import type {
  CampaignWallet,
  ImportWalletsResult,
  ReviewDecisionValue,
} from "../../lib/console/types";
import { useConsoleAuth } from "../../lib/console/auth-context";
import {
  CampaignStatusBadge,
  CopyButton,
  Field,
  InlineAlert,
  PageHeader,
  Panel,
  TonePill,
  inputClassName,
  textareaClassName,
} from "./ui";

export function CampaignDetailView({ campaignId }: { campaignId: string }) {
  const { session } = useConsoleAuth();
  const campaignQuery = useCampaign(campaignId);
  const walletsQuery = useCampaignWallets(campaignId);
  const campaign = campaignQuery.data;
  const wallets = walletsQuery.data ?? null;

  const [walletInput, setWalletInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportWalletsResult | null>(
    null
  );
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<CampaignWallet | null>(null);
  const [decision, setDecision] = useState<ReviewDecisionValue>("approve");
  const [rationale, setRationale] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  const parsed = useMemo(() => parseAddressList(walletInput), [walletInput]);
  const campaignIssue = campaignQuery.error
    ? toClientIssue(campaignQuery.error)
    : null;
  const walletsIssue = walletsQuery.error
    ? toClientIssue(walletsQuery.error)
    : null;

  const handleImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (parsed.addresses.length === 0) return;
    if (parsed.invalid.length > 0) {
      setImportError("Remove invalid addresses before importing.");
      return;
    }
    if (parsed.addresses.length > MAX_IMPORT_WALLETS) {
      setImportError(
        `At most ${MAX_IMPORT_WALLETS} wallets can be imported per request.`
      );
      return;
    }
    setImportError(null);
    setImporting(true);
    try {
      const result = await importCampaignWallets(campaignId, parsed.addresses);
      setImportResult(result);
      setWalletInput("");
      toast.success(
        `Imported ${result.added} wallet${result.added === 1 ? "" : "s"}` +
          (result.duplicates
            ? ` (${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped)`
            : "")
      );
      await Promise.all([walletsQuery.mutate(), campaignQuery.mutate()]);
    } catch (error) {
      setImportError(toClientIssue(error).message);
    } finally {
      setImporting(false);
    }
  };

  const handleRunScreening = async () => {
    setRunError(null);
    setRunning(true);
    try {
      const updated = await runCampaignScreening(campaignId);
      toast.success(
        `Campaign screening finished: ${campaignStatusLabel(updated.screeningStatus)}`
      );
      await Promise.all([campaignQuery.mutate(), walletsQuery.mutate()]);
    } catch (error) {
      setRunError(toClientIssue(error).message);
      toast.error("Campaign screening did not complete");
    } finally {
      setRunning(false);
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const data = await consoleFetch<Record<string, unknown>>(
        `/api/console/campaigns/${campaignId}/export?format=json`
      );
      const label =
        safeFilenamePart(campaign?.name ?? campaignId) || campaignId;
      downloadJson(`campaign-${label}.json`, data);
    } catch (error) {
      toast.error(toClientIssue(error).message);
    } finally {
      setExporting(false);
    }
  };

  const openReview = (wallet: CampaignWallet) => {
    setReviewTarget(wallet);
    setDecision(
      (wallet.reviewDecision?.decision as ReviewDecisionValue | undefined) ??
        "approve"
    );
    setRationale(wallet.reviewDecision?.rationale ?? "");
    setReviewError(null);
  };

  const closeReview = () => {
    setReviewTarget(null);
    setReviewError(null);
  };

  const handleReviewSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reviewTarget) return;
    if (!rationale.trim()) {
      setReviewError("Add a rationale so the decision is explainable later.");
      return;
    }
    setReviewError(null);
    setSavingReview(true);
    try {
      await reviewCampaignWallet(campaignId, reviewTarget.id, {
        decision,
        rationale: rationale.trim(),
      });
      toast.success("Review decision recorded");
      await walletsQuery.mutate();
      closeReview();
    } catch (error) {
      setReviewError(toClientIssue(error).message);
    } finally {
      setSavingReview(false);
    }
  };

  if (campaignIssue && !campaign) {
    return (
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
        <Link
          href="/app/campaigns"
          className="inline-flex w-fit items-center gap-2 text-xs text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All campaigns
        </Link>
        <InlineAlert
          tone="warning"
          title="Campaign could not be loaded"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void campaignQuery.mutate()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        >
          {campaignIssue.message}
        </InlineAlert>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <div>
        <Link
          href="/app/campaigns"
          className="inline-flex items-center gap-2 text-xs text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All campaigns
        </Link>
      </div>

      <PageHeader
        eyebrow="Campaign"
        title={campaign?.name ?? "Loading campaign…"}
        description={
          campaign?.description ||
          "Import participant wallets, run campaign screening, and record reviewer decisions."
        }
        actions={
          <>
            <a
              href={`/api/console/campaigns/${campaignId}/export?format=csv`}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card/70 px-4 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/60"
            >
              <Download className="size-4" aria-hidden="true" />
              Export CSV
            </a>
            <Button
              variant="outline"
              onClick={() => void handleExportJson()}
              disabled={exporting}
            >
              <FileJson className="size-4" aria-hidden="true" />
              {exporting ? "Exporting…" : "Export JSON"}
            </Button>
            <Button
              onClick={() => void handleRunScreening()}
              disabled={running}
            >
              {running ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Play className="size-4" aria-hidden="true" />
              )}
              {running ? "Running screening…" : "Run campaign screening"}
            </Button>
          </>
        }
      />

      {campaign && (
        <Panel
          title="Campaign status"
          description="Status reported by the backend for this campaign."
        >
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Screening</span>
              <CampaignStatusBadge status={campaign.screeningStatus} />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Created</span>
              <span>{formatDateTime(campaign.createdAt)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Updated</span>
              <span>{formatDateTime(campaign.updatedAt)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">Wallets</span>
              <span className="font-semibold tabular-nums">
                {wallets ? wallets.length : "—"}
              </span>
            </div>
          </div>
          {campaign.screeningStatus === "unavailable" && (
            <div className="mt-4">
              <InlineAlert
                tone="warning"
                title="Campaign screening recorded unknown assessments"
              >
                The backend reported that real Solana transaction data was not
                collected for this campaign run. Wallets are marked unknown and
                require human review. Unknown is not a legitimacy or fraud
                determination.
              </InlineAlert>
            </div>
          )}
          {runError && (
            <div className="mt-4">
              <InlineAlert tone="danger" title="Campaign screening failed">
                {runError}
              </InlineAlert>
            </div>
          )}
        </Panel>
      )}

      <Panel
        title="Import participant wallets"
        description={`Paste up to ${MAX_IMPORT_WALLETS} Solana addresses, one per line or comma separated. Duplicates are skipped by the backend.`}
      >
        <form onSubmit={handleImport} className="flex flex-col gap-4">
          <Field label="Wallet addresses" htmlFor="campaign-wallets-input">
            <textarea
              id="campaign-wallets-input"
              value={walletInput}
              onChange={(event) => setWalletInput(event.target.value)}
              rows={5}
              spellCheck={false}
              autoComplete="off"
              placeholder="Enter Solana wallet addresses"
              className={textareaClassName}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>{parsed.addresses.length} valid unique</span>
            <span
              className={parsed.invalid.length ? "text-destructive" : undefined}
            >
              {parsed.invalid.length} invalid
            </span>
            <span>{parsed.duplicates} duplicate</span>
            {parsed.invalid.length > 0 && (
              <span
                className="font-mono text-destructive"
                title={parsed.invalid.join(", ")}
              >
                first invalid: {shortAddress(parsed.invalid[0], 6, 6)}
              </span>
            )}
          </div>
          {importError && (
            <InlineAlert tone="danger" title="Import failed">
              {importError}
            </InlineAlert>
          )}
          {importResult && (
            <InlineAlert tone="primary" title="Import complete">
              Submitted {importResult.submitted}, added {importResult.added},
              skipped {importResult.duplicates} duplicate
              {importResult.duplicates === 1 ? "" : "s"}. Campaign now has{" "}
              {importResult.totalWallets} wallet
              {importResult.totalWallets === 1 ? "" : "s"}.
            </InlineAlert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              disabled={
                importing ||
                parsed.addresses.length === 0 ||
                parsed.invalid.length > 0 ||
                parsed.addresses.length > MAX_IMPORT_WALLETS
              }
            >
              {importing ? (
                <LoaderCircle
                  className="size-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              {importing
                ? "Importing…"
                : `Import ${parsed.addresses.length || ""} wallet${parsed.addresses.length === 1 ? "" : "s"}`.trim()}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              Imported wallets start as unknown until assessed. Import alone
              does not evaluate risk.
            </p>
          </div>
        </form>
      </Panel>

      <Panel
        title="Campaign wallets"
        description="Screening status, assessment summary, and reviewer decisions for imported wallets."
        bodyClassName="px-0 py-0"
      >
        {walletsQuery.isLoading && !wallets ? (
          <div className="p-5">
            <SkeletonList count={4} />
          </div>
        ) : walletsIssue ? (
          <div className="p-5">
            <InlineAlert
              tone="warning"
              title="Wallets unavailable"
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void walletsQuery.mutate()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Retry
                </Button>
              }
            >
              {walletsIssue.message}
            </InlineAlert>
          </div>
        ) : !wallets || wallets.length === 0 ? (
          <div className="p-5">
            <Empty
              icon={Plus}
              title="No wallets imported yet"
              description="Paste participant wallet addresses above to start the campaign."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <caption className="sr-only">
                Wallets imported into this campaign
              </caption>
              <thead>
                <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="px-5 py-3 font-medium">
                    Wallet
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Screening
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Assessment
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">
                    Review decision
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {wallets.map((wallet) => {
                  const assessmentStatus =
                    wallet.assessment?.status ?? "unknown";
                  const limitations = Array.isArray(
                    wallet.assessment?.limitations
                  )
                    ? (wallet.assessment.limitations as unknown[]).filter(
                        (item): item is string => typeof item === "string"
                      )
                    : [];
                  return (
                    <tr key={wallet.id} className="align-top">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-mono text-xs"
                            title={wallet.address}
                          >
                            {shortAddress(wallet.address, 6, 6)}
                          </span>
                          <CopyButton
                            value={wallet.address}
                            label="Copy wallet address"
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Submitted {formatDateTime(wallet.submittedAt)}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <CampaignStatusBadge status={wallet.screeningStatus} />
                      </td>
                      <td className="max-w-[240px] px-5 py-3.5">
                        <TonePill
                          tone={
                            assessmentStatus === "unknown"
                              ? "neutral"
                              : "primary"
                          }
                        >
                          {assessmentStatus}
                        </TonePill>
                        {limitations.length > 0 && (
                          <p
                            className="mt-1.5 line-clamp-2 text-[11px] leading-4 text-muted-foreground"
                            title={limitations.join(" ")}
                          >
                            {limitations[0]}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        {wallet.reviewDecision ? (
                          <div className="flex flex-col gap-1">
                            <TonePill
                              tone={reviewDecisionTone(
                                String(wallet.reviewDecision.decision)
                              )}
                            >
                              {reviewDecisionLabel(
                                String(wallet.reviewDecision.decision)
                              )}
                            </TonePill>
                            <span
                              className="text-[11px] text-muted-foreground"
                              title={String(
                                wallet.reviewDecision.rationale ?? ""
                              )}
                            >
                              {String(
                                wallet.reviewDecision.reviewer ?? "Reviewer"
                              )}
                              {wallet.reviewDecision.recorded_at
                                ? ` · ${formatDateTime(String(wallet.reviewDecision.recorded_at))}`
                                : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            No decision
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openReview(wallet)}
                        >
                          {wallet.reviewDecision
                            ? "Update review"
                            : "Record review"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open) closeReview();
        }}
        title="Reviewer decision"
        description={
          reviewTarget
            ? `Wallet ${shortAddress(reviewTarget.address, 8, 8)} · reviewer ${shortAddress(session?.walletAddress ?? "", 6, 6)}`
            : undefined
        }
        className="max-w-lg"
      >
        {reviewTarget && (
          <form onSubmit={handleReviewSubmit} className="flex flex-col gap-4">
            <div className="rounded-lg border border-border bg-background/50 p-3">
              <p className="font-mono text-[11px] break-all text-muted-foreground">
                {reviewTarget.address}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <TonePill
                  tone={
                    (reviewTarget.assessment?.status ?? "unknown") === "unknown"
                      ? "neutral"
                      : "primary"
                  }
                >
                  Assessment: {reviewTarget.assessment?.status ?? "unknown"}
                </TonePill>
                {(Array.isArray(reviewTarget.assessment?.limitations)
                  ? (reviewTarget.assessment.limitations as unknown[])
                  : []
                )
                  .filter((item): item is string => typeof item === "string")
                  .map((limitation, index) => (
                    <p
                      key={index}
                      className="w-full text-[11px] leading-4 text-muted-foreground"
                    >
                      {limitation}
                    </p>
                  ))}
              </div>
            </div>

            <Field label="Decision" htmlFor="review-decision">
              <select
                id="review-decision"
                value={decision}
                onChange={(event) =>
                  setDecision(event.target.value as ReviewDecisionValue)
                }
                className={inputClassName}
              >
                {REVIEW_DECISIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Rationale"
              htmlFor="review-rationale"
              hint="Recorded with the decision. Required so the review stays explainable."
            >
              <textarea
                id="review-rationale"
                value={rationale}
                onChange={(event) => setRationale(event.target.value)}
                maxLength={4000}
                rows={3}
                required
                placeholder="Why this decision was made"
                className={textareaClassName}
              />
            </Field>
            {reviewError && (
              <InlineAlert tone="danger" title="Decision was not recorded">
                {reviewError}
              </InlineAlert>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <Button
                variant="outline"
                onClick={closeReview}
                disabled={savingReview}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingReview}>
                {savingReview ? "Saving…" : "Save decision"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
