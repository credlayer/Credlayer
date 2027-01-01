"use client";

import { Button } from "../ui";
import { CodeBlock } from "./code-block";
import { InlineAlert, PageHeader, Panel } from "./ui";

const nodeExample = `// Server-side only. Keep both values in your secret manager.
const apiBase = process.env.CREDLAYER_API_URL; // e.g. https://<backend>/api/v1
const screeningKey = process.env.CREDLAYER_SCREENING_API_KEY;

export async function screenCohort(wallets, campaignStartedAt) {
  const response = await fetch(apiBase + "/screen", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": screeningKey,
    },
    body: JSON.stringify({
      wallets,
      thresholds: campaignStartedAt
        ? { campaignStartedAt }
        : undefined,
    }),
  });

  const body = await response.json().catch(() => null);

  if (response.status === 503) {
    // A failed data fetch is a screening failure, never a low-risk result.
    throw new Error(
      "Screening unavailable: " + (body?.error?.code ?? response.status),
    );
  }
  if (response.status === 401) {
    throw new Error("Missing or invalid CredLayer screening key");
  }
  if (!response.ok) {
    throw new Error(
      "CredLayer HTTP " + response.status + ": " + (body?.error?.message ?? ""),
    );
  }

  // { assessmentMode, sources, summary, assessments, clusters }
  return body.data;
}`;

const pythonExample = `import os
import httpx

API_BASE = os.environ["CREDLAYER_API_URL"]           # .../api/v1
SCREENING_KEY = os.environ["CREDLAYER_SCREENING_API_KEY"]

async def screen_cohort(wallets: list[str], campaign_started_at: str | None = None):
    payload: dict = {"wallets": wallets}
    if campaign_started_at:
        payload["thresholds"] = {"campaignStartedAt": campaign_started_at}

    async with httpx.AsyncClient(timeout=90) as client:
        response = await client.post(
            f"{API_BASE}/screen",
            headers={"X-API-Key": SCREENING_KEY},
            json=payload,
        )

    body = response.json()
    if response.status_code == 503:
        code = (body.get("error") or {}).get("code")
        raise RuntimeError(f"Screening unavailable: {code}")
    if response.status_code == 401:
        raise RuntimeError("Missing or invalid CredLayer screening key")
    response.raise_for_status()
    return body["data"]`;

const campaignExample = `// Campaigns use your owner API key (sk_...), not the shared screening key.
const response = await fetch(
  apiBase + "/campaigns/" + campaignId + "/wallets/import",
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": ownerApiKey,
    },
    body: JSON.stringify({ addresses: wallets }),
  },
);`;

export function SdkView() {
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
      <PageHeader
        eyebrow="Developer console"
        title="SDK and integration guide"
        description="Recommended integration patterns for calling CredLayer from a launchpad backend."
        actions={
          <>
            <Button href="/developers/docs" variant="outline">
              API reference
            </Button>
            <Button href="/developers/api-keys">API keys</Button>
          </>
        }
      />

      <InlineAlert tone="neutral" title="Integrate over REST from your server">
        Screening authenticates with a shared server key. Call the API from your
        backend, keep the key in a secret manager, and never place it in browser
        code or a NEXT_PUBLIC_* variable.
      </InlineAlert>

      <Panel title="Integration checklist">
        <ol className="flex flex-col gap-3">
          {[
            {
              title: "Store the screening key on your server",
              body: "Set the same SCREENING_API_KEY value on the CredLayer backend and in your backend's secret manager. Never send it to a browser.",
            },
            {
              title: "Create an owner API key for campaign workflows",
              body: "Create a key in the API keys page for your launchpad owner wallet. Use it for campaign creation, wallet import, review decisions, and exports.",
            },
            {
              title: "Screen cohorts server-side",
              body: "POST 1–100 Solana wallets to /api/v1/screen with the X-API-Key header. Pass campaignStartedAt when you want the campaign-freshness rule evaluated.",
            },
            {
              title: "Treat 503 as a screening failure",
              body: "SCORING_UNAVAILABLE means the Solana data source could not supply evidence. Retry or defer review; never interpret it as low risk.",
            },
            {
              title: "Keep a human in the loop",
              body: "Assessments, clusters, and attestations are advisory evidence. Record reviewer decisions (approve, flag, exclude_pending_review, unknown) with a rationale.",
            },
          ].map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-mono text-[11px] font-semibold text-primary">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{step.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel
        title="Node.js (server-side)"
        description="Fetch example that distinguishes authentication errors from unavailable screening data."
      >
        <CodeBlock code={nodeExample} title="screen-cohort.ts" />
      </Panel>

      <Panel
        title="Python (server-side)"
        description="Equivalent async example using httpx."
      >
        <CodeBlock code={pythonExample} title="screening.py" />
      </Panel>

      <Panel
        title="Campaign workflow"
        description="Owner-scoped endpoints for launchpad campaigns."
      >
        <div className="flex flex-col gap-4">
          <CodeBlock code={campaignExample} title="Import campaign wallets" />
          <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-5 text-muted-foreground">
            <li>
              <code className="font-mono">POST /api/v1/campaigns</code> to
              create a campaign for your allocation round.
            </li>
            <li>
              <code className="font-mono">
                POST /api/v1/campaigns/&#123;id&#125;/wallets/import
              </code>{" "}
              with validated Solana addresses.
            </li>
            <li>
              <code className="font-mono">
                POST /api/v1/campaigns/&#123;id&#125;/screening/run
              </code>{" "}
              to run campaign screening. The current backend records{" "}
              <code className="font-mono">unknown</code> when real transaction
              data is unavailable.
            </li>
            <li>
              <code className="font-mono">
                PATCH
                /api/v1/campaigns/&#123;id&#125;/wallets/&#123;wallet_id&#125;/review
              </code>{" "}
              to record each reviewer decision.
            </li>
            <li>
              <code className="font-mono">
                GET /api/v1/campaigns/&#123;id&#125;/export
              </code>{" "}
              or <code className="font-mono">/export.csv</code> for audit
              records.
            </li>
          </ol>
        </div>
      </Panel>

      <Panel title="@credlayer/sdk package">
        <div className="flex flex-col gap-3 text-xs leading-6 text-muted-foreground">
          <p>
            The repository ships a vendored{" "}
            <code className="font-mono">@credlayer/sdk</code> package that reads
            on-chain records from configured Solana accounts. According to the
            developer guide it still contains placeholder PDAs and mocked score
            decoding, and it is not required for screening.
          </p>
          <p>
            Until those placeholders are replaced, integrate with the REST API
            above rather than relying on the package for production decisions.
          </p>
          <div>
            <Button href="/developers/docs" variant="outline" size="sm">
              Review the REST reference
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
