# CredLayer Backend

FastAPI backend for explainable, rule-based Solana launchpad Sybil screening. Scoring runs in-process over normalized `WalletSignals`; the standalone `models/` code is not imported or required at runtime.

## Configure and run

Requires Python 3.12+ and [uv](https://docs.astral.sh/uv/).

```bash
cd Backend
cp .env.example .env
# Set DATABASE_URL, SOLANA_RPC_URL (or HELIUS_API_KEY), and SCREENING_API_KEY.
uv sync
uv run uvicorn credlayer.main:app --port 8000 --reload
```

`REDIS_URL` is optional and enables wallet-signal caching. Without it, screening still runs. `SOLANA_RPC_URL` should point to the intended cluster (for a testnet MVP, use a testnet/devnet RPC). Supplying only `HELIUS_API_KEY` selects Helius mainnet RPC. Use a secret manager for `SCREENING_API_KEY`, Helius credentials, and database credentials; do not commit them.

Startup logs missing required configuration names without values. `/readyz` reports database, Solana source, screening auth, and Redis status; Redis may be `disabled`. Scoring returns HTTP 503 with stable code `SCORING_UNAVAILABLE` when configuration or the RPC source is unavailable.

## Screen a wallet cohort

`POST /api/v1/screen` requires `X-API-Key: <SCREENING_API_KEY>` (or a Bearer token). The request accepts 1–100 Solana addresses and optional thresholds. Malformed addresses return 400; missing or invalid credentials return 401.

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

The response includes `clusters`, per-wallet `assessments` (`riskLevel`, optional `riskScore`, factors, confidence, `dataCoverage`, and limitations), and summary counts. Each factor has a stable signal name, plain-language description, configured weight, and evidence references such as signatures or wallet addresses. Scores are advisory only; no enforcement command is emitted.

Signals are based on the recent history limit (`SOLANA_HISTORY_LIMIT`, default 100) returned by the RPC provider. The provider batches transaction-detail JSON-RPC requests in small groups (falling back to individual calls when a provider does not support batch payloads), limits concurrent RPC work across the process, uses timeouts and one retry, and optionally caches normalized wallet results in Redis (`SIGNAL_CACHE_TTL_SECONDS`).
 Shared funding requires observed transfer details and timestamps; parsed transfer/program visibility varies by provider. A supplied campaign start time is needed to evaluate the fresh-wallet rule. Reported coverage is not proof of complete chain-wide history.

Interactive API docs: `/docs`.

## Benchmark

Provide one wallet address per line. Optional labels CSV must contain `address,label` columns; the default positive label is `sybil`.

```bash
uv run python scripts/benchmark.py wallets.txt \
  --labels labels.csv \
  --label-source "describe the source" \
  --label-quality "describe known limitations" \
  --output-dir benchmarks
```

The report records wallets scored, clusters flagged, share flagged, configuration, label source and quality, coverage gaps, and—when labels are supplied—precision, recall, and false-positive rate. A wallet is flagged when it is high risk or belongs to a cluster. Reports are not generated or checked into source automatically, and no headline evaluation claim is made until real runs exist.

## Tests

```bash
uv run pytest
uv run ruff check src/credlayer/sybil src/credlayer/api/auth.py src/credlayer/api/v1/scores.py tests/test_sybil_scoring.py tests/test_screen_api.py tests/test_benchmark.py scripts/benchmark.py
```

The endpoint tests use mocked provider responses; they do not verify live provider retention, deployed Railway configuration, or the live testnet.

## `models/` recommendation

The `models/` directory is preserved but excluded from the backend's runtime path. Keep it unchanged while the rules MVP is evaluated; after the team reviews any research or training assets, archive it outside the deployed backend or remove it in a separately reviewed change. Do not use its current scores or README claims as MVP performance evidence.
