"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, Flag, KeyRound, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "../ui";
import { Empty } from "../shared/common-components";
import { SkeletonList } from "../ui";
import {
  createCampaign,
  toClientIssue,
  useCampaigns,
  useConsoleStatus,
} from "../../lib/console/client";
import { formatDateTime, shortAddress } from "../../lib/console/format";
import {
  CampaignStatusBadge,
  Field,
  InlineAlert,
  PageHeader,
  Panel,
  inputClassName,
  textareaClassName,
} from "./ui";

export function CampaignsView() {
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const operatorConnected = Boolean(status?.operator.connected);
  const campaignsQuery = useCampaigns(operatorConnected);
  const campaigns = campaignsQuery.data?.campaigns ?? null;
  const issue = campaignsQuery.error
    ? toClientIssue(campaignsQuery.error)
    : null;

  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Campaign name is required.");
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      const created = await createCampaign({
        name: trimmedName,
        description: description.trim() || undefined,
      });
      toast.success("Campaign created");
      setName("");
      setDescription("");
      setShowForm(false);
      await campaignsQuery.mutate();
      router.push(`/app/campaigns/${created.id}`);
    } catch (error) {
      setFormError(toClientIssue(error).message);
    } finally {
      setCreating(false);
    }
  };

  const isOperatorRejected =
    issue?.code === "OPERATOR_KEY_REJECTED" ||
    issue?.code === "OPERATOR_KEY_MISSING" ||
    issue?.status === 401;

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Campaigns"
        title="Screening campaigns"
        description="Create launchpad campaigns, import participant wallets, and track screening and review status. Campaigns are scoped server-side to the owner wallet of your API key."
        actions={
          operatorConnected ? (
            <>
              <Button
                variant="outline"
                onClick={() => void campaignsQuery.mutate()}
                disabled={campaignsQuery.isValidating}
              >
                <RefreshCw
                  className={`size-4 ${campaignsQuery.isValidating ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
              <Button
                onClick={() => {
                  setShowForm((current) => !current);
                  setFormError(null);
                }}
              >
                {showForm ? (
                  <X className="size-4" aria-hidden="true" />
                ) : (
                  <Plus className="size-4" aria-hidden="true" />
                )}
                {showForm ? "Close form" : "New campaign"}
              </Button>
            </>
          ) : undefined
        }
      />

      {statusQuery.isLoading ? (
        <Panel>
          <SkeletonList count={3} />
        </Panel>
      ) : statusQuery.error ? (
        <InlineAlert
          tone="danger"
          title="Unable to check console status"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void statusQuery.mutate()}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          }
        >
          {toClientIssue(statusQuery.error).message}
        </InlineAlert>
      ) : !operatorConnected ? (
        <Panel title="Operator API key required">
          <Empty
            icon={KeyRound}
            title="Connect an API key to manage campaigns"
            description="The campaign endpoints authenticate with a per-owner API key. The console stores your key in an HttpOnly cookie and calls the backend server-side, so page scripts never read it. Create a key or connect an existing one, then return here."
          />
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Button href="/developers/api-keys">
              Create or connect API key
            </Button>
            <Button href="/developers/docs" variant="outline">
              Read the API reference
            </Button>
          </div>
        </Panel>
      ) : (
        <>
          {showForm && (
            <Panel
              title="New campaign"
              description="Names are scoped to the connected operator key."
            >
              <form onSubmit={handleCreate} className="flex flex-col gap-4">
                <Field label="Campaign name" htmlFor="campaign-name">
                  <input
                    id="campaign-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={256}
                    placeholder="e.g. Season 1 allocation"
                    required
                    className={inputClassName}
                  />
                </Field>
                <Field
                  label="Description"
                  htmlFor="campaign-description"
                  hint="Optional. Up to 4000 characters."
                >
                  <textarea
                    id="campaign-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={4000}
                    rows={3}
                    placeholder="Notes about this allocation round"
                    className={textareaClassName}
                  />
                </Field>
                {formError && (
                  <InlineAlert tone="danger" title="Campaign was not created">
                    {formError}
                  </InlineAlert>
                )}
                <div className="flex flex-wrap gap-3">
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating…" : "Create campaign"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowForm(false);
                      setFormError(null);
                    }}
                    disabled={creating}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </Panel>
          )}

          <Panel
            title="Campaigns"
            description={
              campaignsQuery.data?.operator
                ? `Key ${campaignsQuery.data.operator.prefix}… · owner ${shortAddress(campaignsQuery.data.operator.ownerWallet, 6, 6)}`
                : "Scoped to the connected operator API key."
            }
            bodyClassName="px-0 py-0 sm:px-0"
          >
            {campaignsQuery.isLoading && !campaigns ? (
              <div className="p-5">
                <SkeletonList count={4} />
              </div>
            ) : issue ? (
              <div className="p-5">
                <InlineAlert
                  tone={isOperatorRejected ? "danger" : "warning"}
                  title={
                    isOperatorRejected
                      ? "Operator API key was rejected"
                      : "Campaigns unavailable"
                  }
                  action={
                    isOperatorRejected ? (
                      <Button
                        href="/developers/api-keys"
                        variant="outline"
                        size="sm"
                      >
                        Reconnect key
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void campaignsQuery.mutate()}
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        Retry
                      </Button>
                    )
                  }
                >
                  {issue.message}
                </InlineAlert>
              </div>
            ) : !campaigns || campaigns.length === 0 ? (
              <div className="p-5">
                <Empty
                  icon={Flag}
                  title="No campaigns yet"
                  description="Create a campaign to import participant wallets, run campaign screening, and record reviewer decisions."
                />
                <div className="mt-4 flex justify-center">
                  <Button onClick={() => setShowForm(true)}>
                    <Plus className="size-4" aria-hidden="true" />
                    New campaign
                  </Button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <caption className="sr-only">
                    Screening campaigns scoped to your operator key
                  </caption>
                  <thead>
                    <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th scope="col" className="px-5 py-3 font-medium">
                        Campaign
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Screening status
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Created
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Updated
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 text-right font-medium"
                      >
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {campaigns.map((campaign) => (
                      <tr
                        key={campaign.id}
                        className="transition hover:bg-accent/40"
                      >
                        <td className="px-5 py-3.5">
                          <Link
                            href={`/app/campaigns/${campaign.id}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {campaign.name}
                          </Link>
                          {campaign.description && (
                            <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-muted-foreground">
                              {campaign.description}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <CampaignStatusBadge
                            status={campaign.screeningStatus}
                          />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted-foreground">
                          {formatDateTime(campaign.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted-foreground">
                          {formatDateTime(campaign.updatedAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            href={`/app/campaigns/${campaign.id}`}
                            aria-label={`Open ${campaign.name}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:border-primary/40 hover:text-primary"
                          >
                            <ChevronRight
                              className="size-4"
                              aria-hidden="true"
                            />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
