# CredLayer

CredLayer is building explainable trust and risk tooling for Web3 applications. The current deliverable is a **working testnet MVP for Solana launchpad Sybil screening**: a FastAPI service that fetches recent Solana transaction history, evaluates explicit configurable rules in-process, and returns advisory wallet assessments and clusters with evidence references.

The screen endpoint does not ban, reject, or otherwise enforce an outcome. Launchpads make their own decisions. Results depend on the configured RPC provider's history and parsed transaction coverage. No accuracy, precision, recall, or other performance result is claimed; reproducible measurements require real runs against independently labeled data.

## MVP capabilities

- Provider-neutral `WalletSignals` contract and a Solana JSON-RPC adapter.
- Six separately weighted, explainable rules: shared funding source, synchronized activity, fresh activity relative to a supplied campaign start, repeated programs/amounts, fan-in/fan-out transfers, and limited history.
- `POST /api/v1/screen` returns assessments, connected clusters, evidence, confidence, coverage, limitations, and summary counts.
- Optional Redis cache; PostgreSQL-backed API-key records and database infrastructure remain in the backend.
- Benchmark CLI accepts a wallet list and optional `address,label` CSV and writes configuration, label provenance/quality, coverage gaps, and metrics to a JSON report.

## Quick start

The backend lives in `Backend/`. Configure `DATABASE_URL`, either `SOLANA_RPC_URL` or `HELIUS_API_KEY`, and `SCREENING_API_KEY`. `REDIS_URL` is optional. See [Backend setup](Backend/README.md) for local setup, screening requests, and benchmark usage. API-key values must be stored as deployment secrets and must never be committed.

## Roadmap

### Solana launchpad screening MVP

- [x] In-process, rule-based scoring (no ML service in the runtime path)
- [x] Normalized wallet-signal interface with a Solana adapter
- [x] Six explainable signal rules and cluster screening
- [x] Advisory API response with evidence and data-coverage limitations
- [x] Reproducible benchmark harness and synthetic metric tests
- [ ] Run against a configured testnet RPC and independently labeled wallet cohort
- [ ] Publish measured evaluation results only after real labeled runs

### Future work

- [ ] Add a separately implemented EVM signal-provider adapter
- [ ] Expand historical indexing beyond RPC recent-signature limits
- [ ] Add product workflows for campaigns, audit history, and analyst review
- [ ] Evaluate attestations and other on-chain features independently

## Repository layout

- `Backend/` — FastAPI API, provider adapter, rules, tests, and benchmark command
- `Frontend/` — web application
- `blockchain/` — Solana programs and SDKs
- `models/` — existing standalone ML prototype, not imported or used by the MVP backend
- `docs/` — backend and protocol specifications

For the status and recommendation on `models/`, see the backend setup guide. The MVP leaves that directory unchanged.
