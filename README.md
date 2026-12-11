<div align="center">

# CredLayer

**Trust and risk intelligence for Solana applications**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[Watch the demo](https://www.youtube.com/watch?v=fuk9uYkh3V8) · [Documentation](docs/) · [Developer API](docs/developer-guide.md)

</div>

<p align="center">
  <img src="credlayer-terminal-demo.svg" alt="CredLayer terminal demo" width="100%" />
</p>

CredLayer turns observable Solana wallet activity into reputation and risk signals that applications can use as decision-support context.

A wallet address is an identifier. CredLayer helps answer the next question: **what does this wallet's activity suggest, and what evidence supports that assessment?**

> Scores are not guarantees of safety, honesty, or creditworthiness. Applications remain responsible for their own policies and decisions.

## What CredLayer provides

- **Wallet reputation signals** from public on-chain activity
- **Explainable assessment data** that preserves observed facts and derived signals
- **Solana attestations** through an authorized relayer and the Solana Attestation Service
- **Developer APIs** for server-side score and credential integrations
- **Web and API interfaces** for browsing wallet behavior

## High-level architecture

The architecture separates the user-facing application, analysis services, blockchain data access, persistence, and on-chain attestations.

```mermaid
flowchart TB
    subgraph Consumers["Consumers"]
        USER["User / Wallet"]
        APP["Integrating application"]
    end

    subgraph CredLayer["CredLayer services"]
        UI["Web application"]
        API["Backend API"]
        ANALYSIS["Wallet analysis and risk signals"]
        STORE[("Application database")]
    end

    subgraph External["External data and blockchain"]
        PROVIDER["Solana data provider"]
        SOLANA["Solana network"]
        RELAYER["SAS attestation relayer"]
    end

    USER --> UI
    APP --> API
    UI --> API
    API --> ANALYSIS
    ANALYSIS --> PROVIDER
    PROVIDER --> SOLANA
    ANALYSIS --> STORE
    API --> STORE
    ANALYSIS -->|"Assessment for authorized submission"| RELAYER
    RELAYER --> SOLANA
    API -->|"Read assessment / status"| SOLANA
    API --> UI
```

| Component | Responsibility |
|---|---|
| [Frontend](Frontend/) | Wallet experience, dashboards, and API-backed views |
| [Backend](Backend/) | REST API, persistence, API keys, activity, and service integration |
| [Blockchain](blockchain/) | Solana Attestation Service scripts and TypeScript relayer |
| [SDK](blockchain/sdk/) | Prototype on-chain Solana reader |
| [Documentation](docs/) | API and subsystem specifications |

### Off-chain vs. on-chain

```mermaid
flowchart LR
    subgraph OffChain["Off-chain"]
        DATA["Wallet activity"]
        ENGINE["Analysis and risk evaluation"]
        RESULT["Assessment + evidence"]
        DATA --> ENGINE --> RESULT
    end

    subgraph OnChain["Solana"]
        AUTH["Authorized issuer"]
        RECORD["Assessment attestation"]
        AUTH --> RECORD
    end

    RESULT -->|"Authorized submission"| AUTH
```

- **Off-chain:** activity collection and score or risk evaluation
- **On-chain:** permissioned issuance and storage of submitted assessment attestations

An on-chain attestation confirms that an authorized issuer published a record. It does not prove that every off-chain signal or model prediction was correct.

## Repository structure

```text
Credlayer/
├── Frontend/                 Next.js web application
├── Backend/                  FastAPI service and PostgreSQL models
├── blockchain/
│   ├── sas/                  SAS administration scripts
│   ├── relayer/              Express attestation relayer
│   └── sdk/                  Prototype on-chain reader
├── docs/                     Technical guides and specifications
├── credlayer-terminal-demo.svg
└── README.md
```

## Getting started

### Prerequisites

- Node.js 24+
- Python 3.12+
- [uv](https://docs.astral.sh/uv/)
- PostgreSQL or Supabase
- Redis, optional
- Solana CLI and Node.js tooling for blockchain development

### 1. Clone the repository

```bash
git clone https://github.com/credlayer/Credlayer.git
cd Credlayer
```

### 2. Start the backend

```bash
cd Backend
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run uvicorn credlayer.main:app --port 8000 --reload
```

Configure `DATABASE_URL` and, when needed, `ML_SERVICE_URL` and `RELAYER_SERVICE_URL` in `Backend/.env`.

API documentation is available at <http://localhost:8000/docs>.

### 3. Start the frontend

In a separate terminal:

```bash
cd Frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Open <http://localhost:3000>.

### 4. Start the attestation relayer

In a separate terminal:

```bash
cd blockchain/relayer
cp .env.example .env
npm install
npm run dev
```

The relayer is server-to-server infrastructure. Do not expose its issuer key or use it directly from browser code.

## Environment configuration

| Component | Example file |
|---|---|
| Backend | [`Backend/.env.example`](Backend/.env.example) |
| Frontend | [`Frontend/.env.local.example`](Frontend/.env.local.example) |
| Relayer | [`blockchain/relayer/.env.example`](blockchain/relayer/.env.example) |

Never commit private keys, API secrets, seed phrases, database credentials, or production environment files.

## Core documentation

- [Developer API guide](docs/developer-guide.md)
- [Backend specification](docs/backend-ai-specification.md)
- [Frontend specification](docs/frontend-specification.md)
- [Solana specification](docs/blockchain-solana-specification.md)
- [Backend setup](Backend/README.md)
- [Frontend setup](Frontend/README.md)
- [Relayer setup](blockchain/relayer/README.md)
- [SAS administration](blockchain/sas/README.md)
- [SDK status](blockchain/sdk/README.md)
- [Security policy](SECURITY.md)

## Development status

Some features are implemented, while others remain experimental or require external services and configuration. Before building on a component, check its local README and specification.

| Area | Status |
|---|---|
| FastAPI backend | Implemented |
| Next.js frontend | Implemented |
| PostgreSQL persistence | Implemented |
| API key management | Implemented |
| ML score integration | Requires a compatible configured service |
| SAS relayer | Implemented for development and deployment setup |
| Public SDK | Prototype; not currently production-ready |

## Contributing

1. Review the relevant implementation and specification.
2. Open an issue or discuss a focused change before substantial work.
3. Keep wallet analysis, API behavior, and on-chain authority separate.
4. Add or update tests for behavior that changes.
5. Never commit credentials or private keys.

## License

CredLayer is available under the [MIT License](LICENSE).
