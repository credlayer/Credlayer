# Backend architecture — Sybil screening MVP

## Current scope

The backend is a FastAPI service with PostgreSQL and optional Redis caching. Explainable scoring runs in-process; no ML service, model inference, or runtime dependency on `models/` is present.

### Data flow

1. `POST /api/v1/screen` validates up to 100 Solana addresses and requires an active owner-scoped API key through `X-API-Key` or Bearer authentication.
2. `SolanaWalletSignalProvider` queries a bounded recent history window through the configured JSON-RPC source, batches transaction-detail requests (falling back to individual calls when batch payloads are unsupported), limits process-wide concurrency, uses timeouts and one retry, and optionally caches normalized wallets in Redis.
3. Provider responses are mapped to normalized `WalletSignals` and transaction/transfer records.
4. The chain-neutral `Scorer` evaluates six weighted rules and returns explainable factors with transaction/address evidence.
5. Cluster aggregation connects wallets with shared signal evidence. Results are advisory only; the API never instructs a launchpad to ban or reject a wallet.

## Signals and interpretation

- `shared_funding_source`: multiple cohort wallets receive funds from one observed source within a configured time window.
- `synchronized_activity`: several cohort wallets have observed activity at the same normalized block index (Solana slot in v1) or within a short time bucket.
- `fresh_wallet`: earliest observed activity is close to a caller-supplied `campaignStartedAt`; this is not proof of account creation time.
- `repeated_identical_behavior`: repeated observed program-sequence or amount patterns across cohort wallets.
- `fan_in_out`: observed transfers show a fan-in/fan-out counterparty pattern.
- `very_little_history`: only a small number of transactions are available.

These are heuristics, not proof of common ownership or malicious behavior. Program, native transfer, token/inner-instruction, timestamp, and history visibility depends on provider responses and retention.

## Configuration

Required in Railway/runtime configuration:

- `DATABASE_URL` — PostgreSQL URL; `postgres://` and `postgresql://` are normalized for asyncpg.
- One of `SOLANA_RPC_URL` (explicit cluster endpoint) or `HELIUS_API_KEY` (Helius mainnet RPC).
- `CORS_ORIGINS` — exact browser origins allowed to obtain and use wallet sessions.

Optional:

- `REDIS_URL` — caching only; screening remains available without Redis.
- `SOLANA_HISTORY_LIMIT`, `SIGNAL_CACHE_TTL_SECONDS`, `RPC_TIMEOUT_SECONDS`, `RPC_CONCURRENCY` — behavior/performance tuning.

Startup logs missing configuration names only. `/readyz` reports database/source/auth readiness and reports Redis as `disabled` if omitted. API-key creation and legacy console data routes require a wallet session. Nonces expire and
are single-use; session cookies are short-lived and HttpOnly. Unconfigured or unavailable
screening returns HTTP 503 with stable `SCORING_UNAVAILABLE` code.

## API contract

`POST /api/v1/screen` accepts 1–100 wallet addresses, with optional thresholds for funding/synchronization windows, cohort sizes, freshness, campaign start, low-history threshold, per-signal weights, and risk bands. Malformed addresses return 400, missing/invalid API keys return 401, and unconfigured/unavailable scoring returns 503. Swagger/OpenAPI is served at `/docs`.

The score is a capped 0–100 sum of configured rule weights, not a probability; default medium/high cutoffs are 30/60. `confidence` is a heuristic from recent-window coverage and transaction count, not a calibrated probability.

Response fields: `clusters[]` (`members`, `sharedSignals[]`, `evidence`), `assessments[]` (`address`, `riskLevel`, optional `riskScore`, `factors[]`, `confidence`, `dataCoverage`, `limitations[]`), and summary counts.

## Coverage and reliability limits

- Only recent signatures up to `SOLANA_HISTORY_LIMIT` are requested; the adapter does not paginate arbitrary history.
- Provider archival retention, parsed inner instructions, token-transfer visibility, transaction versions, and timestamps can limit evidence.
- Low/partial history reduces confidence. No history does not imply safety.
- Automated tests use mocked RPC data; deployed Railway credentials and live testnet behavior have not been verified.

## Benchmark

`Backend/scripts/benchmark.py` reads one address per line and optionally a CSV with `address,label`. It writes a timestamped JSON report containing configuration, label source/quality, coverage gaps, flagged share, clusters, assessments, and precision/recall/false-positive rate when labels are supplied. Wallets are flagged when high-risk or in a detected cluster. Synthetic fixture metrics are test-only; there are no real performance claims in documentation.

## Roadmap

- [x] In-process rules, normalized provider contract, and Solana adapter
- [x] Six explainable factors and cohort cluster endpoint
- [x] Coverage/limitations disclosure, optional cache, retry/timeout, benchmark harness
- [x] Rule, endpoint, and synthetic benchmark tests
- [ ] Validate live testnet RPC with an independently labeled wallet cohort
- [ ] Add historical pagination/archive support
- [ ] Add an EVM adapter after its own normalized mapping and tests

## `models/`

Leave the existing directory untouched for now, but keep it out of the deployment/runtime path. Review its research assets separately, then archive it outside the backend or remove it in a separately reviewed change. Existing model scores/README claims are not evidence about this rules MVP.
