# CredLayer Backend API Specification — Solana Sybil Screening MVP

**Status:** Implemented MVP contract; live testnet verification and labeled evaluation remain pending.

## Purpose and boundaries

CredLayer's first MVP is an explainable, rule-based Sybil-screening service for Solana launchpads. It fetches a bounded recent history window from a configured Solana JSON-RPC source, normalizes observations, applies in-process rules, and returns wallet assessments and related clusters. It is chain-agnostic below the provider adapter through `WalletSignalProvider` and `WalletSignals`.

The API is advisory. It does not ban, reject, block, or decide eligibility for a wallet. A signal is evidence for a launchpad to evaluate, not proof of shared ownership, fraud, or malicious intent. The MVP does not call an ML service, load models, or claim measured performance.

## Runtime components

- **FastAPI:** application and OpenAPI docs at `/docs`.
- **PostgreSQL:** configured by `DATABASE_URL`; also supports the existing API-key-management data model.
- **Authentication:** screening endpoint compares `X-API-Key` or Bearer token against `SCREENING_API_KEY` using constant-time comparison.
- **Solana data:** configure `SOLANA_RPC_URL` for a selected cluster or `HELIUS_API_KEY` for Helius mainnet RPC.
- **Redis:** optional `REDIS_URL` cache for normalized per-wallet signals.
- **Scoring:** pure in-process Python rules over `WalletSignals`; no chain RPC types enter the scorer.

## Required configuration

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `SOLANA_RPC_URL` or `HELIUS_API_KEY` | One | Solana history source; explicit RPC URL takes precedence |
| `SCREENING_API_KEY` | Yes | Shared secret for screening route authentication |
| `REDIS_URL` | No | Optional signal cache |

Tuning variables: `SOLANA_HISTORY_LIMIT` (default 100, maximum 1000), `SIGNAL_CACHE_TTL_SECONDS`, `RPC_TIMEOUT_SECONDS`, and `RPC_CONCURRENCY`. Values are not credentials. Keep secret variables in Railway's environment settings; never include secret values in logs, reports, source, or Git.

Startup logs missing configuration names only. `/readyz` checks the database, data source, auth config, and Redis (reported as `disabled` when omitted). Screening configuration/provider failures return HTTP 503 with `SCORING_UNAVAILABLE`. Invalid/missing authentication returns 401.

## Screening endpoint

`POST /api/v1/screen`

- Authentication: `X-API-Key` or `Authorization: Bearer ...`.
- Request cap: 1–100 wallet addresses, deduplicated before provider calls.
- Address validation: Base58 decodes to a 32-byte Solana public key; invalid addresses return HTTP 400.
- Optional `thresholds`: per-request windows/counts, launch/campaign time, and weights for all six signal names.

Example request shape:

```json
{
  "wallets": ["11111111111111111111111111111111"],
  "thresholds": {
    "fundingWindowSeconds": 3600,
    "syncWindowSeconds": 30,
    "syncWalletCount": 3,
    "repeatedBehaviorMin": 3,
    "fanThreshold": 3,
    "lowHistoryTransactions": 5,
    "freshnessWindowSeconds": 86400,
    "campaignStartedAt": "2026-12-17T00:00:00Z",
    "mediumRiskThreshold": 30,
    "highRiskThreshold": 60
  }
}
```

Response `data` contains:

- `assessments[]`: `address`, `riskLevel` (`low`, `medium`, `high`), optional `riskScore`, `factors[]`, `confidence`, `dataCoverage`, and `limitations[]`.
- `factors[]`: `name`, plain-language `description`, numeric configured `weight`, and `evidence[]` references (signature or wallet references).
- `clusters[]`: cohort `members`, `sharedSignals[]`, and cluster evidence references.
- `summary`: wallets screened, clusters flagged, and assessment counts by risk level.

An empty/partial source history may yield an absent score or low confidence; absence of evidence is not evidence of safety. No enforcement instructions appear in the contract.

## Signal definitions

1. **Shared funding source:** cohort members receive transfers from a common source inside `fundingWindowSeconds`.
2. **Synchronized activity:** at least `syncWalletCount` cohort members transact at the same normalized block index (Solana slot in v1) or in a `syncWindowSeconds` bucket.
3. **Fresh wallet:** earliest observed activity falls within `freshnessWindowSeconds` of `campaignStartedAt`. This measures first-seen activity, not creation time.
4. **Repeated identical behavior:** cohort members share repeated program-sequence or amount patterns.
5. **Fan-in/fan-out:** transfers connect a wallet to several counterparties according to `fanThreshold`.
6. **Very little history:** available transaction count is at or below `lowHistoryTransactions`.

Each rule may be weighted independently (0–100). Rule thresholds, weights, and medium/high risk-score cutoffs are configurable per request; defaults are 30 and 60 on the capped 0–100 weighted rule-point scale. `riskScore` is not a probability. `confidence` is a heuristic based on requested-window coverage and observed transaction count, not a calibrated probability. Rules and weights are a starting heuristic, not validated detection rates.

## Provider limits and reliability

The first adapter requests a recent signature window per wallet, batches transaction-detail JSON-RPC requests in small groups (falling back to individual calls when batch payloads are unsupported), and caches normalized observations when Redis is available. RPC concurrency is bounded process-wide; calls have timeouts, one retry, and honor a first 429 `Retry-After`.
 Cache/provider errors do not expose credential values.

The adapter does not yet paginate arbitrarily old history. Provider retention, archival availability, parsed token and inner-instruction visibility, versioned transaction support, and missing timestamps can all reduce coverage. Assessments include observed coverage and limitations. Live-provider/testnet behavior remains unverified by the automated suite.

## Benchmarking and evaluation

`Backend/scripts/benchmark.py` accepts a line-oriented wallet list and optional CSV labels with `address,label`. It writes a timestamped JSON report containing input-file SHA-256 fingerprints, screened count, clusters flagged, flagged share, rule/configuration values, label source and quality, matched/unmatched label coverage, data-coverage gaps, assessments, and clusters.
 When labels are present it reports precision, recall, and false-positive rate; no label file yields no evaluation metrics. The flag policy is high-risk assessment or cluster membership.

Synthetic fixtures validate metric calculations only. Do not cite these fixtures as detection results or place headline numbers in project documentation. Real evaluation requires a documented external label source, quality review, provider/coverage statement, and saved reproducible configuration/report.

## Roadmap

- [x] In-process scoring and normalized Solana provider boundary
- [x] Six configurable explainable rules and cluster assessment
- [x] Advisory API with validation, auth, readiness, and stable unavailable error
- [x] Optional Redis cache, bounded RPC concurrency, timeout/retry
- [x] Benchmark harness and synthetic metric tests
- [ ] Run the deployed testnet configuration against a reviewed, labeled cohort
- [ ] Design pagination/archive strategy and quantify source coverage
- [ ] Add EVM provider only after a separate normalized adapter and tests

`models/` remains unchanged but is outside this runtime; archive or remove only after separate review of its research assets.
