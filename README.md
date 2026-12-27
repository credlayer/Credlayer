<div align="center">

# CredLayer

**Explainable trust and risk infrastructure for Solana**

Find suspicious wallet relationships, see the evidence, and make better participation decisions.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Backend: FastAPI](https://img.shields.io/badge/backend-FastAPI-009688)
![Frontend: Next.js](https://img.shields.io/badge/frontend-Next.js-000000)
![Chain: Solana](https://img.shields.io/badge/chain-Solana-9945FF)

[Website](https://credlayer1.vercel.app) ·
[API docs](https://credlayer-production-2a8d1c04.up.railway.app/docs) ·
[Colosseum](https://colosseum.com/arena/projects/credlayer-1) ·
[GitHub](https://github.com/Zakariasisu5/Credlayer)

</div>

---

## Contents

- [Overview](#overview)
- [Why it exists](#why-it-exists)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Screening rules](#screening-rules)
- [API quick start](#api-quick-start)
- [Run it locally](#run-it-locally)
- [Benchmarking](#benchmarking)
- [Repository layout](#repository-layout)
- [Status](#status)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

CredLayer is an open-source screening API for Web3 applications. The current MVP does **Sybil screening for Solana launchpads**: submit a group of wallets and get back an assessment for each one, the clusters of wallets that look connected, and the evidence behind every flag.

> **Advisory only.** CredLayer never bans or rejects anyone. Your application makes the final call.

| You get | Meaning |
| --- | --- |
| **Wallet assessments** | A risk level per wallet |
| **Connected clusters** | Wallets that appear to act together |
| **Triggered rules** | Which screening rules fired |
| **Evidence** | The transactions and links behind each flag |
| **Confidence and coverage** | How much transaction data was actually available |

## Why it exists

Participation systems assume one wallet equals one participant. A single operator can run many wallets to farm airdrops, reward campaigns, or launchpad allocations, while real users lose out. Checking wallets one at a time misses the relationships between them. CredLayer evaluates the **group**.

## How it works

```mermaid
flowchart TD
    A["Launchpad"] -->|"POST /api/v1/screen"| B["REST API"]
    B --> C["API key auth"]
    C --> D["Screening orchestrator"]
    D --> E["Solana adapter"]
    E <--> F[("Solana RPC")]
    E --> G["WalletSignals"]
    G --> H["Six screening rules"]
    H --> I["Weighted aggregation"]
    I --> J["Assessments, clusters,<br/>evidence, coverage"]
    J --> A
```

1. A launchpad submits a group of wallet addresses.
2. The Solana adapter fetches transaction history from the configured RPC provider.
3. History is normalized into a provider-neutral `WalletSignals` structure.
4. Six rules evaluate the wallets and their relationships.
5. Results are weighted, and related wallets are grouped into clusters.
6. The API returns assessments with evidence, confidence, and data coverage.

`WalletSignals` is the architectural boundary: rules never see provider-specific data, so the engine is not tied to one RPC provider.

## Architecture

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        L["Launchpad backend"]
        W["Web app<br/>(Next.js)"]
    end

    subgraph Backend["Backend (FastAPI)"]
        API["REST API + auth"]
        ORC["Screening orchestrator"]
        RULES["Rules engine<br/>(6 rules)"]
        AGG["Aggregation + clustering"]
    end

    subgraph Data["Data layer"]
        ADP["Solana adapter"]
        SIG["WalletSignals<br/>(provider-neutral)"]
    end

    subgraph Infra["Infrastructure"]
        PG[("PostgreSQL")]
        RD[("Redis<br/>optional cache")]
        RPC[("Solana RPC")]
    end

    L --> API
    W --> API
    API --> ORC
    ORC --> ADP
    ADP --> RPC
    ADP --> SIG
    SIG --> RULES
    RULES --> AGG
    AGG --> API
    API --- PG
    ORC -.-> RD
```

## Screening rules

| Rule | What it looks at | Caveat |
| --- | --- | --- |
| **Shared funding source** | Wallets funded by a common address | Shared funding alone does not prove common ownership |
| **Synchronized activity** | Similar actions in short time windows | Popular apps can cause the same pattern |
| **Campaign freshness** | Activity recency relative to the campaign start you supply | Needs a campaign start in the request |
| **Repeated behavior** | Repeated program interactions or amounts | Common usage also looks similar |
| **Fan-in / fan-out** | Funds moving into or out of many wallets | Context, not proof |
| **Limited history** | Too little transaction history | A data gap, not evidence of wrongdoing |

## API quick start

**Base URL:** `https://credlayer-production-2a8d1c04.up.railway.app`
**Interactive docs:** [`/docs`](https://credlayer-production-2a8d1c04.up.railway.app/docs)

Create an API key from the authenticated console, then use that owner-scoped key for
screening and campaign integration requests:

```bash
curl -X POST https://credlayer-production-2a8d1c04.up.railway.app/api/v1/screen \
  -H "X-API-Key: $CREDLAYER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "wallets": ["WALLET_ADDRESS_1", "WALLET_ADDRESS_2"] }'
```

- Console sign-in uses a one-time wallet-signature challenge at `/api/v1/auth/nonce` and
  `/api/v1/auth/verify`; the backend sets a short-lived HttpOnly session cookie.
- Create, list, and revoke API keys through session-authenticated `/api/v1/api-keys`
  endpoints. The key owner is derived from the verified wallet session.
- Send integration keys as `X-API-Key` or `Authorization: Bearer <key>`.
- The request takes a `wallets` list and optional `thresholds`. The Swagger docs list the exact fields.
- The response includes `summary` counts (wallets screened, clusters flagged, high, medium, low, and unknown risk) plus per-wallet and per-cluster results.
- Keep API keys on the server. Never put them in frontend code or a public repo.

> **A failed data fetch is not a low-risk result.** If no configured evidence source can produce a result, the API returns `503 SCORING_UNAVAILABLE`. Verified SAS attestations can support an explicitly partial attestation-only response; missing transaction history never becomes a low-risk result.

## Run it locally

**Requirements:** Python with [uv](https://docs.astral.sh/uv/), PostgreSQL, a Solana RPC endpoint, and optionally Redis.

```bash
git clone https://github.com/Zakariasisu5/Credlayer.git
cd Credlayer/Backend
cp .env.example .env      # then edit the values below
uv sync
uv run uvicorn credlayer.main:app --port 8000 --reload
```

Open <http://localhost:8000/docs>. Run the tests with `uv run pytest`.

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `CORS_ORIGINS` | Console | Exact allowed browser origins for wallet-session authentication |
| `SOLANA_RPC_URL` | One of these | Solana RPC endpoint |
| `HELIUS_API_KEY` | One of these | Use Helius mainnet RPC instead |
| `RELAYER_URL`, `RELAYER_API_KEY` | No | Read-only SAS attestation verification |
| `REDIS_URL` | No | Optional cache; screening works without it |

Never commit `.env` files or keys. Full configuration is in [Backend/README.md](Backend/README.md). The web app lives in [Frontend/](Frontend/README.md) (Next.js).

## Benchmarking

A CLI evaluates screening against labeled wallets. Provide one address per line and an optional `address,label` CSV.

```bash
cd Backend
uv run python scripts/benchmark.py wallets.txt \
  --labels labels.csv \
  --label-source "where the labels came from" \
  --label-quality "known limitations" \
  --output-dir benchmarks
```

The JSON report covers configuration, label provenance and quality, data coverage, coverage gaps, and metrics.

> CredLayer does **not** claim verified accuracy, precision, recall, or false-positive rates. Those need an independently labeled dataset and reproducible runs.

## Repository layout

```text
Backend/      FastAPI service, Solana adapter, WalletSignals, rules, tests, benchmark CLI
Frontend/     Next.js web app
blockchain/   Relayer, SAS integration, and SDK for Solana attestations
docs/         Backend, blockchain, and frontend specifications
```

## Status

| Capability | Status |
| --- | --- |
| Screening endpoint, Solana RPC adapter, WalletSignals | ✅ Implemented |
| Six weighted rules, clusters, evidence, confidence and coverage | ✅ Implemented |
| API-key auth, benchmark CLI | ✅ Implemented |
| Redis caching | 🟡 Optional |
| Independently validated detection performance | ⬜ Not yet |

## Limitations

- Shared behavior does not prove shared ownership.
- Results depend on the RPC provider's history and parsed-transaction coverage.
- Missing data is uncertainty, not guilt.
- Attestation code exists but is not a screening signal until issuer trust, schema, wallet binding, expiry, and verification are evaluated.

## Roadmap

- [ ] Validate the pipeline against a testnet RPC provider
- [ ] Build an independently labeled evaluation dataset
- [ ] Measure detection performance and false positives
- [ ] Improve transaction coverage and reliability
- [ ] More data adapters and historical indexing
- [ ] Campaign-level workflows, analyst review tools, and screening history

## Contributing

1. Fork the repo and create a feature branch.
2. Make your change and add or update tests.
3. Open a pull request that explains the change. For large changes, open an issue first.

See [SECURITY.md](SECURITY.md) to report vulnerabilities.

## License

[MIT](LICENSE) © 2026 Zakaria Sisu

<div align="center">

*Making on-chain trust more transparent, explainable, and measurable.*

</div>
