"use client";

import { useConsoleStatus } from "../../lib/console/client";
import { CodeBlock } from "./code-block";
import { InlineAlert, PageHeader, Panel } from "./ui";

const sections = [
  { id: "overview", title: "Overview" },
  { id: "authentication", title: "Authentication" },
  { id: "screening", title: "Screening" },
  { id: "thresholds", title: "Thresholds" },
  { id: "campaigns", title: "Campaigns" },
  { id: "api-keys", title: "API keys" },
  { id: "usage", title: "Usage and logs" },
  { id: "attestations", title: "Attestations" },
  { id: "errors", title: "Errors and limits" },
];

const screeningCurl = `# Server-side only. Use an owner-scoped integration key.
curl -X POST "$CREDLAYER_API_URL/api/v1/screen" \\
  -H "X-API-Key: $CREDLAYER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "wallets": ["<SOLANA_ADDRESS_1>", "<SOLANA_ADDRESS_2>"],
    "thresholds": { "campaignStartedAt": "2026-01-01T00:00:00Z" }
  }'`;

const screeningResponse = `{
  "success": true,
  "data": {
    "runId": "<SCREENING_RUN_ID>",
    "assessmentMode": "complete",
    "sources": { "transactions": "ok", "attestations": "ok" },
    "summary": {
      "walletsScreened": 2, "clustersFlagged": 0,
      "highRisk": 0, "mediumRisk": 0, "lowRisk": 2, "unknownRisk": 0
    },
    "assessments": [{
      "address": "<SOLANA_ADDRESS_1>",
      "riskLevel": "low",
      "assessmentType": "transaction_analysis",
      "riskScore": 0,
      "factors": [],
      "confidence": 0.4,
      "dataCoverage": 0.6,
      "limitations": ["Complete historical coverage could not be verified."],
      "attestation": {
        "source": "sas_attestation", "status": "not_found",
        "verified": false, "trustScore": null, "riskLevel": null,
        "issuer": null, "expiresAt": null, "attestationPda": null
      }
    }],
    "clusters": []
  },
  "timestamp": "2026-01-01T00:00:00Z"
}`;

const clusterShape = `{
  "members": ["<SOLANA_ADDRESS_1>", "<SOLANA_ADDRESS_2>"],
  "sharedSignals": [{
    "name": "shared_funding_source",
    "description": "Multiple screened wallets received funds from the same address within the configured funding window.",
    "weight": 25,
    "evidence": ["wallet:<FUNDING_SOURCE>", "wallet:<SOLANA_ADDRESS_1>", "wallet:<SOLANA_ADDRESS_2>", "tx:<SIGNATURE>"]
  }],
  "evidence": ["wallet:<FUNDING_SOURCE>", "tx:<SIGNATURE>"]
}`;

const errorsShape = `{
  "success": false,
  "error": {
    "code": "SCORING_UNAVAILABLE",
    "message": "The configured Solana data source is temporarily unavailable.",
    "statusCode": 503,
    "details": null
  },
  "timestamp": "2026-01-01T00:00:00Z"
}`;

const campaignCreate = `curl -X POST "$CREDLAYER_API_URL/api/v1/campaigns" \\
  -H "X-API-Key: $CREDLAYER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "name": "Season 1 allocation", "description": "Optional notes" }'`;

const campaignImport = `curl -X POST "$CREDLAYER_API_URL/api/v1/campaigns/$CAMPAIGN_ID/wallets/import" \\
  -H "X-API-Key: $CREDLAYER_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "addresses": ["<SOLANA_ADDRESS_1>", "<SOLANA_ADDRESS_2>"] }'`;

const campaignReview = `curl -X PATCH "$CREDLAYER_API_URL/api/v1/campaigns/$CAMPAIGN_ID/wallets/$WALLET_ID/review" \\
  -H "Cookie: credlayer_session=$CREDLAYER_SESSION" \\
  -H "Origin: $CREDLAYER_APP_ORIGIN" \\
  -H "Content-Type: application/json" \\
  -d '{ "decision": "flag", "rationale": "Review shared funding evidence" }'`;

const apiKeyCreate = `curl -X POST "$CREDLAYER_API_URL/api/v1/api-keys" \\
  -H "Cookie: credlayer_session=$CREDLAYER_SESSION" \\
  -H "Origin: $CREDLAYER_APP_ORIGIN" \\
  -H "Content-Type: application/json" \\
  -d '{ "name": "production-backend" }'`;

const apiKeyList = `curl "$CREDLAYER_API_URL/api/v1/api-keys" \\
  -H "Cookie: credlayer_session=$CREDLAYER_SESSION" \\
  -H "Origin: $CREDLAYER_APP_ORIGIN"`;

const authNonce = `curl -X POST "$CREDLAYER_API_URL/api/v1/auth/nonce" \\
  -H "Origin: $CREDLAYER_APP_ORIGIN" \\
  -H "Content-Type: application/json" \\
  -d '{ "walletAddress": "<CONNECTED_SOLANA_WALLET>" }'`;

const authVerify = `curl -i -X POST "$CREDLAYER_API_URL/api/v1/auth/verify" \\
  -H "Origin: $CREDLAYER_APP_ORIGIN" \\
  -H "Content-Type: application/json" \\
  -d '{ "walletAddress": "<CONNECTED_SOLANA_WALLET>", "nonce": "<ONE_TIME_NONCE>", "message": "<EXACT_SERVER_MESSAGE>", "signature": "<BASE64_SIGNATURE>" }'`;

function EndpointRow({
  method,
  path,
  auth,
  description,
}: {
  method: string;
  path: string;
  auth: string;
  description: string;
}) {
  return (
    <tr className="align-top">
      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-semibold text-primary">
        {method}
      </td>
      <td className="px-3 py-2.5 font-mono text-[11px] break-all">{path}</td>
      <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-muted-foreground">
        {auth}
      </td>
      <td className="px-3 py-2.5 text-[11px] leading-4 text-muted-foreground">
        {description}
      </td>
    </tr>
  );
}

function TableShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[620px] text-left">{children}</table>
    </div>
  );
}

export function DocsView() {
  const statusQuery = useConsoleStatus();
  const apiBaseUrl =
    statusQuery.data?.backend.apiBaseUrl ??
    "https://<your-credlayer-backend>/api/v1";

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Developer console"
        title="API reference"
        description="The endpoints and schemas implemented by the CredLayer FastAPI backend, as consumed by this console. All responses use the {success, data, timestamp} envelope unless noted."
      />

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="API reference sections" className="hidden lg:block">
          <div className="sticky top-24 flex flex-col gap-1 rounded-xl border border-border bg-card/60 p-3">
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                {section.title}
              </a>
            ))}
          </div>
        </nav>

        <div className="flex min-w-0 flex-col gap-5">
          <section id="overview" className="scroll-mt-24">
            <Panel title="Overview">
              <div className="flex flex-col gap-4 text-xs leading-6 text-muted-foreground">
                <p>
                  CredLayer is an advisory, rule-based Solana wallet-risk and
                  Sybil screening API for launchpads. It evaluates a cohort of
                  wallets and returns per-wallet assessments, connected
                  clusters, the rules that fired, and the evidence behind every
                  flag. It never bans or rejects a wallet.
                </p>
                <div className="rounded-lg border border-border bg-background/50 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Base URL
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-foreground">
                    {apiBaseUrl}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-foreground">Ground rules</p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      Keep every API key server-side. Never ship a key in
                      browser code.
                    </li>
                    <li>
                      A failed data fetch is not a low-risk result. HTTP 503
                      with{" "}
                      <code className="font-mono">SCORING_UNAVAILABLE</code>{" "}
                      means screening failed.
                    </li>
                    <li>
                      Scores are a capped 0–100 sum of rule weights, not a
                      probability. Confidence is a heuristic, not calibrated.
                    </li>
                    <li>
                      Results depend on recent transaction history visible to
                      the configured Solana RPC provider.
                    </li>
                  </ul>
                </div>
                <div className="rounded-lg border border-border bg-background/50 p-3">
                  <p className="font-semibold text-foreground">
                    How this console calls the API
                  </p>
                  <p className="mt-1">
                    The console routes requests through{" "}
                    <code className="font-mono">/api/console/*</code> on the
                    Next.js server. Dashboard operations use a 24-hour, HttpOnly
                    wallet session. Screening and campaign integration requests
                    use a separate owner-scoped API key stored only by the
                    server.
                  </p>
                </div>
              </div>
            </Panel>
          </section>

          <section id="authentication" className="scroll-mt-24">
            <Panel title="Authentication">
              <div className="flex flex-col gap-4 text-xs leading-6 text-muted-foreground">
                <p>
                  Console operations use a wallet-authenticated session.
                  External screening and campaign integration requests use{" "}
                  <code className="font-mono">X-API-Key</code> (or{" "}
                  <code className="font-mono">
                    Authorization: Bearer &lt;key&gt;
                  </code>
                  ). Never use the dashboard session as an integration key.
                </p>
                <TableShell>
                  <thead>
                    <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">
                        Credential
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Used by
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Notes
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr className="align-top">
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        credlayer_session
                      </td>
                      <td className="px-3 py-2.5 text-[11px]">
                        Console, key management, reviews, logs
                      </td>
                      <td className="px-3 py-2.5 text-[11px] leading-4">
                        Established by SIWS signature verification. HttpOnly,
                        24-hour expiry, and bound to the approved Origin.
                      </td>
                    </tr>
                    <tr className="align-top">
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        sk_… owner keys
                      </td>
                      <td className="px-3 py-2.5 text-[11px]">
                        Screening and campaign integration requests
                      </td>
                      <td className="px-3 py-2.5 text-[11px] leading-4">
                        Created from a signed-in console session. The backend
                        derives the owner, stores a SHA-256 hash, and shows the
                        secret once. Requests are scoped to that wallet.
                      </td>
                    </tr>
                  </tbody>
                </TableShell>
                <InlineAlert tone="neutral" title="Key lifecycle">
                  Revocation is soft deletion (
                  <code className="font-mono">isActive = false</code>). There is
                  no atomic rotate endpoint: create a replacement, deploy it,
                  verify, then revoke the old key.
                </InlineAlert>
                <p>
                  Request a one-time challenge from{" "}
                  <code className="font-mono">POST /api/v1/auth/nonce</code>{" "}
                  with <code className="font-mono">walletAddress</code>. The
                  response contains the exact SIWS{" "}
                  <code className="font-mono">message</code>,
                  <code className="font-mono">nonce</code>, and{" "}
                  <code className="font-mono">expiresAt</code>. Sign that exact
                  message, then submit{" "}
                  <code className="font-mono">walletAddress</code>,
                  <code className="font-mono">nonce</code>,{" "}
                  <code className="font-mono">message</code>, and base64{" "}
                  <code className="font-mono">signature</code> to{" "}
                  <code className="font-mono">POST /api/v1/auth/verify</code>.
                  It sets the HttpOnly session cookie;{" "}
                  <code className="font-mono">GET /api/v1/auth/me</code>{" "}
                  validates it and{" "}
                  <code className="font-mono">DELETE /api/v1/auth/session</code>{" "}
                  revokes it.
                </p>
                <p>
                  Nonce responses contain{" "}
                  <code className="font-mono">
                    data: {"{ walletAddress, nonce, message, expiresAt }"}
                  </code>
                  . Signature verification returns{" "}
                  <code className="font-mono">
                    data: {"{ walletAddress, expiresAt }"}
                  </code>{" "}
                  and sets <code className="font-mono">credlayer_session</code>:
                  HttpOnly, 86,400 seconds,{" "}
                  <code className="font-mono">Path=/api/v1</code>, Secure in
                  production, and SameSite=None in production/Lax in
                  development. The console BFF bridges the opaque value to a
                  same-origin HttpOnly cookie; browser code cannot read it.
                </p>
                <div className="grid gap-3 lg:grid-cols-2">
                  <CodeBlock code={authNonce} title="Request nonce" />
                  <CodeBlock code={authVerify} title="Verify signature" />
                </div>
              </div>
            </Panel>
          </section>

          <section id="screening" className="scroll-mt-24">
            <Panel title="Screening — POST /api/v1/screen">
              <div className="flex flex-col gap-4 text-xs leading-6 text-muted-foreground">
                <p>
                  Submit 1–100 Solana wallets. The backend collects recent
                  transaction history from the configured RPC provider, runs the
                  screening rules, and optionally attaches verified SAS
                  attestation evidence from the relayer.
                </p>
                <CodeBlock code={screeningCurl} title="Request (cURL)" />
                <CodeBlock
                  code={screeningResponse}
                  title="Illustrative response shape (values vary)"
                />
                <div>
                  <p className="font-semibold text-foreground">
                    Key response fields
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      <code className="font-mono">assessmentMode</code>:{" "}
                      <code className="font-mono">complete</code> (all
                      transaction lookups completed),{" "}
                      <code className="font-mono">partial</code> (some wallet
                      transaction lookups failed), or{" "}
                      <code className="font-mono">
                        partial_attestation_only
                      </code>{" "}
                      (transaction data unavailable; only verified attestations
                      used, no scores or clusters).
                    </li>
                    <li>
                      <code className="font-mono">sources</code>:{" "}
                      <code className="font-mono">transactions</code> and{" "}
                      <code className="font-mono">attestations</code> are each{" "}
                      <code className="font-mono">ok</code>,{" "}
                      <code className="font-mono">partial</code>,{" "}
                      <code className="font-mono">unavailable</code>, or{" "}
                      <code className="font-mono">not_configured</code>.
                    </li>
                    <li>
                      <code className="font-mono">assessments[]</code>:{" "}
                      <code className="font-mono">address</code>,{" "}
                      <code className="font-mono">riskLevel</code> (high,
                      medium, low, unknown), optional{" "}
                      <code className="font-mono">riskScore</code>,{" "}
                      <code className="font-mono">factors[]</code> (name,
                      description, weight, evidence),{" "}
                      <code className="font-mono">confidence</code>,{" "}
                      <code className="font-mono">dataCoverage</code>,{" "}
                      <code className="font-mono">limitations[]</code>, and{" "}
                      <code className="font-mono">attestation</code>.
                    </li>
                    <li>
                      <code className="font-mono">clusters[]</code>:{" "}
                      <code className="font-mono">members[]</code>,{" "}
                      <code className="font-mono">sharedSignals[]</code> (the
                      same factor shape), and{" "}
                      <code className="font-mono">evidence[]</code>.
                    </li>
                    <li>
                      Evidence references are prefixed:{" "}
                      <code className="font-mono">wallet:&lt;address&gt;</code>{" "}
                      and{" "}
                      <code className="font-mono">tx:&lt;signature&gt;</code>.
                    </li>
                  </ul>
                </div>
                <p>
                  Saved run history is owner-scoped to the wallet session:
                  <code className="font-mono">
                    {" "}
                    GET /api/v1/developer/screening-runs
                  </code>{" "}
                  accepts <code className="font-mono">offset</code> and{" "}
                  <code className="font-mono">limit</code>;{" "}
                  <code className="font-mono">GET</code> and{" "}
                  <code className="font-mono">
                    DELETE /api/v1/developer/screening-runs/&lt;id&gt;
                  </code>{" "}
                  open or delete an owned run.
                </p>
                <div>
                  <p className="font-semibold text-foreground">
                    Signals evaluated
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {[
                      [
                        "Shared funding source",
                        "Cohort wallets funded by a common address within the funding window. Shared funding alone does not prove common ownership.",
                      ],
                      [
                        "Synchronized activity",
                        "Several cohort wallets active at the same block or within a short window. Popular apps can produce similar patterns.",
                      ],
                      [
                        "Campaign-fresh activity",
                        "Earliest observed activity is close to the supplied campaign start. This is not account creation time.",
                      ],
                      [
                        "Repeated identical behavior",
                        "Repeated observed program sequences or amount patterns across cohort wallets.",
                      ],
                      [
                        "Fan-in / fan-out",
                        "Transfers showing many counterparties around a wallet. Context, not proof.",
                      ],
                      [
                        "Limited history",
                        "Too few transactions available. A data gap, not evidence of wrongdoing.",
                      ],
                    ].map(([name, description]) => (
                      <div
                        key={name}
                        className="rounded-lg border border-border bg-background/40 p-3"
                      >
                        <p className="text-[11px] font-semibold text-foreground">
                          {name}
                        </p>
                        <p className="mt-1 text-[11px] leading-4">
                          {description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>
          </section>

          <section id="thresholds" className="scroll-mt-24">
            <Panel
              title="Signal thresholds"
              description="Optional thresholds object accepted by POST /api/v1/screen. Omitted fields use backend defaults."
            >
              <TableShell>
                <thead>
                  <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Field
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Default
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Allowed range
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Purpose
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[11px]">
                  {[
                    [
                      "fundingWindowSeconds",
                      "3600",
                      "1–604800",
                      "Max gap between funding transfers from a shared source",
                    ],
                    [
                      "syncWindowSeconds",
                      "30",
                      "1–3600",
                      "Short window for synchronized activity",
                    ],
                    [
                      "syncWalletCount",
                      "3",
                      "2–100",
                      "Wallets needed to trigger synchronized activity",
                    ],
                    [
                      "repeatedBehaviorMin",
                      "3",
                      "2–100",
                      "Wallets needed to trigger repeated behavior",
                    ],
                    [
                      "fanThreshold",
                      "3",
                      "2–100",
                      "Counterparties needed for fan-in / fan-out",
                    ],
                    [
                      "lowHistoryTransactions",
                      "5",
                      "0–1000",
                      "Below this transaction count, limited history applies",
                    ],
                    [
                      "freshnessWindowSeconds",
                      "86400",
                      "1–2592000",
                      "Distance from campaign start for fresh activity",
                    ],
                    [
                      "campaignStartedAt",
                      "null",
                      "ISO-8601 date-time",
                      "Required for the campaign-freshness rule",
                    ],
                    [
                      "mediumRiskThreshold",
                      "30",
                      "0–100",
                      "Score at or above this is medium risk",
                    ],
                    [
                      "highRiskThreshold",
                      "60",
                      "0–100",
                      "Score at or above this is high risk; must exceed medium",
                    ],
                    [
                      "weights",
                      "per-signal defaults",
                      "0–100 per signal",
                      "Rule weight map; unknown signal names are rejected",
                    ],
                  ].map((row) => (
                    <tr key={row[0]} className="align-top">
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {row[0]}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono">
                        {row[1]}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono">
                        {row[2]}
                      </td>
                      <td className="px-3 py-2 leading-4 text-muted-foreground">
                        {row[3]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableShell>
              <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
                Default weights: shared funding 25, synchronized activity 20,
                fresh activity 10, repeated behavior 15, fan-in / fan-out 20,
                limited history 10. The score is capped at 100.
              </p>
            </Panel>
          </section>

          <section id="campaigns" className="scroll-mt-24">
            <Panel
              title="Campaigns"
              description="Owner-scoped launchpad campaigns. Every route requires an owner API key in X-API-Key or Authorization: Bearer."
            >
              <div className="flex flex-col gap-4">
                <TableShell>
                  <thead>
                    <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">
                        Method
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Path
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Auth
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Purpose
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <EndpointRow
                      method="GET"
                      path="/api/v1/campaigns?limit=50&offset=0"
                      auth="Owner key"
                      description="List campaigns owned by the key's wallet. limit 1–100."
                    />
                    <EndpointRow
                      method="POST"
                      path="/api/v1/campaigns"
                      auth="Owner key"
                      description="Create a campaign: { name (1–256), description? (≤4000) }. Returns 201."
                    />
                    <EndpointRow
                      method="GET"
                      path="/api/v1/campaigns/{campaign_id}"
                      auth="Owner key"
                      description="Fetch one campaign owned by the key's wallet; 404 otherwise."
                    />
                    <EndpointRow
                      method="POST"
                      path="/api/v1/campaigns/{campaign_id}/wallets/import"
                      auth="Owner key"
                      description="Import 1–1000 valid Solana addresses. Returns { submitted, added, duplicates, totalWallets }."
                    />
                    <EndpointRow
                      method="GET"
                      path="/api/v1/campaigns/{campaign_id}/wallets?limit=1000"
                      auth="Owner key"
                      description="List imported campaign wallets with screeningStatus, assessment, and reviewDecision."
                    />
                    <EndpointRow
                      method="POST"
                      path="/api/v1/campaigns/{campaign_id}/screening/run"
                      auth="Owner key"
                      description="Run campaign screening. The current backend records unknown when real transaction data is unavailable."
                    />
                    <EndpointRow
                      method="PATCH"
                      path="/api/v1/campaigns/{campaign_id}/wallets/{wallet_id}/review"
                      auth="Wallet session"
                      description="Record { decision, rationale }; the reviewer wallet and timestamp are derived by the backend."
                    />
                    <EndpointRow
                      method="GET"
                      path="/api/v1/campaigns/{campaign_id}/export"
                      auth="Owner key"
                      description="JSON export of the campaign, wallets, and an assessment notice."
                    />
                    <EndpointRow
                      method="GET"
                      path="/api/v1/campaigns/{campaign_id}/export.csv"
                      auth="Owner key"
                      description="CSV download of wallet status, assessment status, decision, and limitation."
                    />
                  </tbody>
                </TableShell>
                <div className="grid gap-3 lg:grid-cols-2">
                  <CodeBlock code={campaignCreate} title="Create campaign" />
                  <CodeBlock code={campaignImport} title="Import wallets" />
                  <CodeBlock
                    code={campaignReview}
                    title="Record review decision"
                  />
                  <div className="rounded-lg border border-border bg-background/50 p-3 text-[11px] leading-5 text-muted-foreground">
                    <p className="font-semibold text-foreground">
                      Review decisions
                    </p>
                    <p className="mt-1">
                      Allowed values: <code className="font-mono">approve</code>
                      , <code className="font-mono">flag</code>,{" "}
                      <code className="font-mono">exclude_pending_review</code>,{" "}
                      <code className="font-mono">unknown</code>. The backend
                      stores the decision, reviewer, rationale, and a recorded
                      timestamp.
                    </p>
                  </div>
                </div>
              </div>
            </Panel>
          </section>

          <section id="api-keys" className="scroll-mt-24">
            <Panel title="API keys">
              <div className="flex flex-col gap-4">
                <TableShell>
                  <thead>
                    <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">
                        Method
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Path
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Auth
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Purpose
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <EndpointRow
                      method="POST"
                      path="/api/v1/api-keys"
                      auth="Wallet session"
                      description="Create { name, permissions? }. Owner is derived from the session; secret is returned once."
                    />
                    <EndpointRow
                      method="GET"
                      path="/api/v1/api-keys"
                      auth="Wallet session"
                      description="List only the signed-in wallet's key metadata. Secrets are never listed."
                    />
                    <EndpointRow
                      method="DELETE"
                      path="/api/v1/api-keys/{key_id}"
                      auth="Wallet session"
                      description="Revoke a key owned by the signed-in wallet. Existing requests using it are rejected immediately."
                    />
                  </tbody>
                </TableShell>
                <CodeBlock code={apiKeyCreate} title="Create key" />
                <CodeBlock code={apiKeyList} title="List keys" />
                <p className="text-[11px] leading-4 text-muted-foreground">
                  Permissions are stored as JSON metadata. Endpoint-level scope
                  enforcement is not implemented by the backend yet, so do not
                  treat scopes as an authorization boundary.
                </p>
              </div>
            </Panel>
          </section>

          <section id="usage" className="scroll-mt-24">
            <Panel title="Usage and request logs">
              <TableShell>
                <thead>
                  <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Method
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Path
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Purpose
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <EndpointRow
                    method="GET"
                    path="/api/v1/developer/requests?owner_wallet={wallet}&limit=100"
                    auth="—"
                    description="Latest logged API-key requests: method, endpoint, statusCode, durationMs, errorMessage, createdAt."
                  />
                  <EndpointRow
                    method="GET"
                    path="/api/v1/request-logs/stats/{owner_wallet}"
                    auth="—"
                    description="Aggregate counts: totalRequests, successful, errors, unauthorized, rateLimited."
                  />
                  <EndpointRow
                    method="GET"
                    path="/readyz"
                    auth="—"
                    description="Readiness probe: database, solana_data_source, screening_auth, redis. Unenveloped JSON; 503 when degraded."
                  />
                  <EndpointRow
                    method="GET"
                    path="/healthz"
                    auth="—"
                    description="Liveness probe: { status: 'ok' }."
                  />
                </tbody>
              </TableShell>
              <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
                Requests are logged only when an API key is presented. Portal
                polling routes (developer requests, request-logs, api-keys) are
                excluded from business usage logs.
              </p>
            </Panel>
          </section>

          <section id="attestations" className="scroll-mt-24">
            <Panel title="Attestation evidence">
              <div className="flex flex-col gap-4 text-xs leading-6 text-muted-foreground">
                <p>
                  Screening performs a read-only lookup against the configured
                  SAS relayer and attaches an{" "}
                  <code className="font-mono">attestation</code> object to each
                  assessment. Attestations are evidence, not a screening signal:
                  only a verified attestation carries trust data, and every
                  other status is non-evidence.
                </p>
                <div className="rounded-lg border border-border bg-background/50 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Attestation fields
                  </p>
                  <p className="mt-1">
                    <code className="font-mono">source</code> (sas_attestation),{" "}
                    <code className="font-mono">status</code>,{" "}
                    <code className="font-mono">verified</code>,{" "}
                    <code className="font-mono">trustScore</code>,{" "}
                    <code className="font-mono">riskLevel</code> (SAS value),
                    and <code className="font-mono">issuer</code>,{" "}
                    <code className="font-mono">expiresAt</code>,{" "}
                    <code className="font-mono">attestationPda</code>.
                  </p>
                </div>
                <TableShell>
                  <thead>
                    <tr className="border-b border-border font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Meaning
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[11px]">
                    {[
                      [
                        "verified",
                        "Accepted attestation. Trust data is present and safe to display.",
                      ],
                      [
                        "not_found",
                        "No attestation exists for the wallet. Absence is not a risk signal.",
                      ],
                      [
                        "unavailable",
                        "The relayer lookup failed. Unavailable is not the same as not found.",
                      ],
                      [
                        "expired",
                        "The attestation exists but is expired and was not used.",
                      ],
                      [
                        "invalid_issuer / invalid_schema / invalid_owner / invalid_credential / invalid_nonce / invalid_data",
                        "Verification failed; the attestation was not used as evidence.",
                      ],
                    ].map(([status, meaning]) => (
                      <tr key={status}>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {status}
                        </td>
                        <td className="px-3 py-2 leading-4 text-muted-foreground">
                          {meaning}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                <p>
                  If transaction data is unavailable but at least one verified
                  attestation exists, the screening response uses{" "}
                  <code className="font-mono">
                    assessmentMode: partial_attestation_only
                  </code>{" "}
                  with no clusters and no scores; wallets without a verified
                  attestation are <code className="font-mono">unknown</code>.
                </p>
              </div>
            </Panel>
          </section>

          <section id="errors" className="scroll-mt-24">
            <Panel title="Errors, limits, and caveats">
              <div className="flex flex-col gap-4 text-xs leading-6 text-muted-foreground">
                <CodeBlock code={errorsShape} title="Error envelope" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <CodeBlock
                    code={clusterShape}
                    title="Cluster shape (example references)"
                  />
                  <div className="rounded-lg border border-border bg-background/50 p-3 text-[11px] leading-5">
                    <p className="font-semibold text-foreground">
                      Status codes
                    </p>
                    <ul className="mt-1 space-y-1">
                      <li>
                        <code className="font-mono">400</code> invalid addresses
                        or thresholds
                      </li>
                      <li>
                        <code className="font-mono">401</code> missing, invalid,
                        revoked, or expired key
                      </li>
                      <li>
                        <code className="font-mono">404</code> resource not
                        found (campaign, wallet, key)
                      </li>
                      <li>
                        <code className="font-mono">422</code> schema validation
                        failed
                      </li>
                      <li>
                        <code className="font-mono">500</code> unexpected
                        backend error
                      </li>
                      <li>
                        <code className="font-mono">503</code>{" "}
                        SCORING_UNAVAILABLE or unconfigured screening
                      </li>
                    </ul>
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background/50 p-3 text-[11px] leading-5">
                  <p className="font-semibold text-foreground">
                    Console BFF error codes
                  </p>
                  <p className="mt-1">
                    The console returns the same error envelope with additional
                    codes:{" "}
                    <code className="font-mono">OPERATOR_KEY_MISSING</code>,{" "}
                    <code className="font-mono">OPERATOR_KEY_REJECTED</code>,{" "}
                    <code className="font-mono">SCREENING_NOT_CONFIGURED</code>,{" "}
                    <code className="font-mono">SCREENING_AUTH_FAILED</code>,{" "}
                    <code className="font-mono">
                      BACKEND_DATABASE_UNAVAILABLE
                    </code>
                    , <code className="font-mono">BACKEND_UNAVAILABLE</code>,
                    and <code className="font-mono">BACKEND_TIMEOUT</code>.
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-foreground">Known limits</p>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>
                      Only recent signatures up to the backend history limit are
                      requested; history is not paginated arbitrarily.
                    </li>
                    <li>
                      Provider retention, parsed inner instructions, token
                      transfers, and timestamps limit available evidence.
                    </li>
                    <li>
                      No rate limiting is implemented by the backend yet, and
                      permissions metadata is not enforced.
                    </li>
                    <li>
                      CredLayer does not claim verified accuracy, precision, or
                      false-positive rates. Results are advisory.
                    </li>
                  </ul>
                </div>
              </div>
            </Panel>
          </section>
        </div>
      </div>
    </div>
  );
}
