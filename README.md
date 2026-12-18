CredLayer

Explainable Trust & Risk Infrastructure for Solana

Detect coordinated wallet behavior. Understand the evidence. Make better allocation decisions.

CredLayer is building explainable trust and risk tooling for Web3 applications, starting with a Solana launchpad Sybil screening MVP.

Launchpads distribute tokens, rewards, and campaign allocations across hundreds or thousands of wallets. But wallet count does not necessarily represent the number of independent participants. Coordinated wallets can share funding sources, interact within similar time windows, repeat transaction patterns, and participate in campaigns using limited transaction histories.

CredLayer helps launchpads investigate these patterns through configurable, rule-based screening that produces explainable wallet assessments, connected clusters, and supporting evidence.

Unlike opaque risk scores, CredLayer shows why a wallet or group of wallets receives a particular risk assessment.

<details>
<summary><strong>Project at a glance</strong></summary>Category| Details
Project| CredLayer
Focus| Web3 Trust & Risk Infrastructure
Current product| Solana launchpad Sybil screening
Stage| Working testnet MVP
Architecture| FastAPI + Solana JSON-RPC
Detection approach| Explainable, rule-based scoring
ML dependency| None in the MVP runtime
Decision model| Advisory, human-controlled
Target users| Solana launchpads and Web3 applications

</details>---

The Problem

More wallets do not necessarily mean more real participants.

Web3 campaigns often use wallet-based participation and allocation systems. This creates opportunities for coordinated actors to operate multiple wallets to influence reward distributions, token allocations, and campaign outcomes.

A group of wallets may appear independent while exhibiting suspicious relationships such as:

- Shared funding sources.
- Transactions occurring within unusually close time windows.
- Repeated interactions with the same programs.
- Repeated transaction amounts and behavioral patterns.
- Fan-in and fan-out transfer relationships.
- Limited transaction histories relative to campaign activity.

Individually, these signals do not prove malicious activity. However, when evaluated together, they can provide useful evidence for further investigation.

The missing infrastructure

Many screening approaches focus on producing a score without showing the underlying evidence.

Launchpad operators need more than a number. They need to understand:

1. Which wallets exhibit suspicious patterns?
2. What relationships connect those wallets?
3. Which observable signals triggered the assessment?
4. How much relevant transaction data was available?
5. What limitations should influence the interpretation?

CredLayer addresses this need through explainable, evidence-backed screening.

---

Our Solution

CredLayer transforms observable Solana transaction activity into structured, explainable risk assessments.

A launchpad submits a cohort of wallet addresses. CredLayer retrieves available transaction history, normalizes wallet activity, evaluates six configurable detection rules, and returns individual assessments and connected wallet clusters.

Each result includes supporting evidence, confidence information, data coverage, and known limitations.

CredLayer does not automatically ban wallets, reject participants, or enforce allocation decisions. It gives launchpad teams the information they need to make informed decisions.

What makes CredLayer different?

Capability| What it provides
Explainability| Every triggered rule has supporting evidence.
Configurability| Detection thresholds and rule weights can be adjusted.
Cohort analysis| Wallet relationships can be represented as connected clusters.
Provider neutrality| Normalized wallet signals separate screening logic from the underlying data provider.
Evidence coverage| Results communicate data availability and limitations.
Advisory decisions| Launchpads retain complete control over enforcement.

---

How CredLayer Works

Screening architecture

CredLayer follows a modular architecture that separates blockchain data retrieval, signal normalization, rule evaluation, and API response generation.

flowchart TD
    A["Launchpad / Application"] --> B["CredLayer FastAPI"]
    B --> C["API Key Authentication"]
    C --> D["Request Validation"]
    D --> E["Screening Orchestrator"]

    E --> F["Solana JSON-RPC Adapter"]
    F --> G["Solana RPC Provider"]

    G --> H["Transaction History"]
    H --> I["WalletSignals Normalization"]

    I --> J["Rule Evaluation Engine"]

    J --> K["Shared Funding"]
    J --> L["Synchronized Activity"]
    J --> M["Campaign Freshness"]
    J --> N["Repeated Behavior"]
    J --> O["Fan-in / Fan-out"]
    J --> P["Limited History"]

    K --> Q["Risk Aggregation"]
    L --> Q
    M --> Q
    N --> Q
    O --> Q
    P --> Q

    Q --> R["Wallet Assessments"]
    Q --> S["Connected Clusters"]
    Q --> T["Evidence & Coverage"]

    R --> U["Screening Response"]
    S --> U
    T --> U

    U --> V["Launchpad Review"]

End-to-end screening flow

sequenceDiagram
    autonumber
    participant L as Launchpad
    participant API as CredLayer API
    participant RPC as Solana RPC
    participant N as Signal Normalizer
    participant E as Rule Engine
    participant C as Cluster Engine

    L->>API: POST /api/v1/screen
    API->>API: Authenticate API key
    API->>API: Validate wallet cohort
    API->>RPC: Fetch available transaction history
    RPC-->>API: Transaction data
    API->>N: Normalize wallet activity
    N-->>E: WalletSignals
    E->>E: Evaluate six detection rules
    E-->>C: Scores and relationship evidence
    C->>C: Build connected wallet clusters
    C-->>API: Assessments, evidence and coverage
    API-->>L: Explainable screening response
    L->>L: Independent human review

---

The Six Detection Signals

CredLayer currently evaluates six separately weighted and explainable rules.

1. Shared Funding Source

Identifies wallets that receive funding from the same source within a configurable observation window.

Why it matters: Multiple wallets funded by a common source may indicate coordinated wallet creation or operation.

Evidence: Funding-source relationships and relevant transaction references.

2. Synchronized Activity

Identifies wallet activity occurring within unusually close time windows.

Why it matters: Coordinated wallets may perform similar actions within short intervals.

Evidence: Relevant wallet activity and observed timestamps.

3. Campaign-Relative Freshness

Identifies wallets whose observed activity is unusually recent relative to a supplied campaign start time.

Why it matters: Newly active wallets participating around the same campaign period may deserve additional investigation.

Evidence: Observed activity timestamps and campaign-relative timing.

4. Repeated Behavior

Detects repeated program interactions and transaction amount patterns.

Why it matters: Wallets exhibiting recurring transaction patterns may share similar operational behavior.

Evidence: Repeated program interactions and amount patterns.

5. Fan-in / Fan-out Transfers

Identifies transfer structures where multiple wallets send funds to a common wallet or funds flow from a common wallet to multiple recipients.

Why it matters: These relationships can expose potential coordination structures within a wallet cohort.

Evidence: Transfer relationships and wallet connections.

6. Limited Transaction History

Identifies wallets with transaction histories below a configurable minimum.

Why it matters: Wallets with limited histories provide less behavioral context for risk assessment.

Evidence: Available transaction-history coverage and transaction counts.

Important: None of these signals independently establishes that a wallet is malicious. CredLayer evaluates observable patterns, not intent.

---

Risk Scoring and Explainability

CredLayer uses an in-process, configurable, rule-based scoring engine.

Each detection rule has an independently configurable weight. Triggered rules contribute to an aggregate risk assessment according to the configured scoring logic.

The API supports configurable medium-risk and high-risk thresholds.

flowchart TD
    A["Normalized Wallet Signals"] --> B["Evaluate Detection Rules"]
    B --> C["Identify Triggered Signals"]
    C --> D["Apply Configured Rule Weights"]
    D --> E["Aggregate Risk Score"]
    E --> F{"Risk Thresholds"}
    F -->|Below Medium| G["Lower Risk"]
    F -->|Medium Threshold Reached| H["Medium Risk"]
    F -->|High Threshold Reached| I["High Risk"]
    G --> J["Attach Evidence and Coverage"]
    H --> J
    I --> J
    J --> K["Advisory Assessment"]

The actual interpretation of an assessment depends on:

- Configured thresholds and weights.
- Available transaction history.
- RPC provider coverage.
- Parsed transaction information.
- The quality and completeness of the underlying evidence.

CredLayer does not claim that a particular risk score is equivalent to a probability of malicious behavior.

Explainability by design

A screening result should help an analyst answer:

- What triggered the assessment?
- Which transactions support the finding?
- Which other wallets are connected?
- Was enough transaction history available?
- What information could not be retrieved?

This makes the result more useful for investigation than an unexplained numerical score.

---

Wallet Clustering

Beyond individual wallet assessments, CredLayer identifies connected wallet groups based on relationships discovered through the configured screening rules.

flowchart TD
    A["Wallet Cohort"] --> B["Evaluate Wallet Relationships"]
    B --> C["Identify Shared Evidence"]
    C --> D["Construct Wallet Relationship Graph"]
    D --> E["Identify Connected Components"]
    E --> F["Generate Wallet Clusters"]
    F --> G["Attach Supporting Evidence"]

For example, several wallets may exhibit a shared funding relationship and synchronized activity.

Instead of examining each wallet independently, an analyst can investigate the relationship between the wallets as a group.

Clusters represent detected relationships, not confirmed criminal or fraudulent organizations.

---

Technical Architecture

CredLayer is designed around modular components so the screening engine can evolve without becoming tightly coupled to one blockchain data provider.

flowchart TB
    subgraph CLIENT["Client Layer"]
        A["Launchpad Dashboard"]
        B["External Web3 Applications"]
    end

    subgraph BACKEND["Backend - FastAPI"]
        C["API Routes"]
        D["Authentication"]
        E["Request Validation"]
        F["Screening Orchestrator"]
        G["WalletSignals Contract"]
        H["Rule Engine"]
        I["Cluster Analysis"]
        J["Response Serializer"]
    end

    subgraph DATA["Blockchain Data Layer"]
        K["Solana JSON-RPC Adapter"]
        L["RPC Provider"]
        M["Transaction History"]
    end

    subgraph INFRA["Supporting Infrastructure"]
        N["PostgreSQL"]
        O["Optional Redis Cache"]
    end

    subgraph FUTURE["Future Research"]
        P["Independent ML Prototype"]
        Q["Additional Chain Adapters"]
        R["Attestation Evaluation"]
    end

    A --> C
    B --> C
    C --> D
    D --> E
    E --> F
    F --> K
    K --> L
    L --> M
    M --> G
    G --> H
    H --> I
    I --> J

    D <--> N
    F <--> O

    P -.-> H
    Q -.-> G
    R -.-> H

Architecture components

Component| Responsibility
FastAPI| Exposes the screening API.
API authentication| Protects authorized screening access.
Solana adapter| Retrieves available blockchain transaction data.
WalletSignals| Normalizes provider data into a consistent contract.
Rule engine| Evaluates the six detection signals.
Cluster analysis| Identifies connected wallet relationships.
Response serializer| Returns assessments, evidence, confidence and coverage.
PostgreSQL| Supports persistent API-key records and backend infrastructure.
Redis| Optional caching infrastructure.

Provider-neutral data contract

The "WalletSignals" contract separates the detection engine from the underlying blockchain data provider.

This allows future providers and chain-specific adapters to supply normalized wallet information without requiring the screening rules to be rewritten for every provider.

The current implementation uses a Solana JSON-RPC adapter.

---

API Integration

CredLayer exposes a REST API for programmatic wallet cohort screening.

Screen a wallet cohort

"POST /api/v1/screen"

Authentication: API key required.

Request body:

{
  "wallets": [
    "SOLANA_WALLET_ADDRESS_1",
    "SOLANA_WALLET_ADDRESS_2",
    "SOLANA_WALLET_ADDRESS_3"
  ],
  "thresholds": {
    "fundingWindowSeconds": 3600,
    "syncWindowSeconds": 30,
    "syncWalletCount": 3,
    "repeatedBehaviorMin": 3,
    "fanThreshold": 3,
    "lowHistoryTransactions": 5,
    "freshnessWindowSeconds": 86400,
    "campaignStartedAt": "2026-12-17T10:30:00.000Z",
    "mediumRiskThreshold": 30,
    "highRiskThreshold": 60
  }
}

The example illustrates configurable screening parameters. The API's actual supported defaults and validation constraints are defined by the backend schema.

Example cURL:

curl -X POST \
  "https://YOUR_API_DOMAIN/api/v1/screen" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d @request.json

Use the actual authentication header configured by the backend.

Response capabilities

The screening response provides:

- Individual wallet assessments.
- Risk scores and classifications.
- Connected wallet clusters.
- Triggered detection signals.
- Supporting evidence references.
- Confidence information.
- Transaction data coverage.
- Known limitations.
- Summary counts.

See the live API documentation for the exact response schema and available fields.

Production API documentation: "Open CredLayer Swagger" (https://credlayer-production-2a8d1c04.up.railway.app/docs)

---

Benchmarking and Evaluation

CredLayer includes a benchmark CLI designed to evaluate screening behavior against independently labeled wallet cohorts.

The benchmark accepts:

1. A list of wallet addresses.
2. An optional CSV containing "address,label" records.
3. Screening configuration.

It produces a JSON report containing:

- Screening configuration.
- Label provenance and quality.
- Data coverage gaps.
- Evaluation metrics.

The benchmark framework is designed to support reproducible evaluation rather than relying on unsupported performance claims.

Evaluation methodology

A meaningful evaluation requires independently labeled examples.

CredLayer does not currently claim measured precision, recall, accuracy, or detection performance.

The next evaluation milestone is to run the benchmark against a configured testnet RPC and independently labeled wallet cohort.

Only after these runs should performance metrics be published.

---

Technology Stack

Layer| Technology
Backend API| Python, FastAPI
Blockchain| Solana
Data retrieval| Solana JSON-RPC
Data integration| Provider-neutral WalletSignals
Detection| Python, configurable rule engine
Persistence| PostgreSQL
Caching| Redis (optional)
Frontend| Web application
Benchmarking| Python CLI and JSON reports
Blockchain programs| Solana programs and SDKs

The MVP does not require an external ML inference service.

The existing "models/" directory contains a standalone ML prototype. It is not imported or used by the current screening backend.

---

Repository Structure

CredLayer/
│
├── Backend/
│   ├── API/
│   ├── providers/
│   ├── screening/
│   ├── rules/
│   ├── tests/
│   ├── benchmark/
│   └── README.md
│
├── Frontend/
│   └── ...
│
├── blockchain/
│   ├── programs/
│   └── SDKs/
│
├── models/
│   └── Standalone ML prototype
│
├── docs/
│   ├── backend specifications
│   └── protocol specifications
│
└── README.md

The directory names above describe the logical organization; consult the repository for the exact file-level structure.

---

Getting Started

Prerequisites

- Python environment supported by the backend.
- Solana RPC endpoint or Helius API key.
- PostgreSQL database.
- Redis instance (optional).

Environment configuration

The backend requires the following configuration:

DATABASE_URL=your_postgresql_connection_string

SOLANA_RPC_URL=your_solana_rpc_endpoint

# Alternatively, configure Helius:
HELIUS_API_KEY=your_helius_api_key

SCREENING_API_KEY=your_screening_api_key

# Optional:
REDIS_URL=your_redis_connection_string

Configure either "SOLANA_RPC_URL" or "HELIUS_API_KEY" according to the backend's provider configuration.

Never commit API keys, RPC credentials, database passwords, or deployment secrets.

Run locally

The backend contains its own setup instructions, dependencies, database configuration, and execution commands.

Start with:

"Backend Setup Guide" (Backend/README.md)

This guide also covers screening requests and benchmark CLI usage.

---

Security and Decision Responsibility

CredLayer is designed as advisory screening infrastructure.

- API access is authenticated.
- API keys are stored as deployment secrets.
- Wallet assessments are based on available data and configured rules.
- Screening does not automatically ban or reject wallets.
- Launchpads retain decision-making authority.
- Evidence provenance and coverage limitations are returned to support human review.

CredLayer does not claim to establish real-world identity, prove common ownership, or determine malicious intent from wallet activity alone.

---

Current Status

Solana launchpad screening MVP

Capability| Status
In-process rule-based scoring| Implemented
Provider-neutral WalletSignals contract| Implemented
Solana JSON-RPC adapter| Implemented
Six explainable detection rules| Implemented
Connected wallet clustering| Implemented
Evidence-backed API responses| Implemented
Confidence and coverage reporting| Implemented
Benchmark CLI| Implemented
Synthetic metric tests| Implemented
Real testnet cohort evaluation| Pending
Independently labeled performance evaluation| Pending

The current deliverable is a working testnet MVP. Its evaluation against independently labeled real-world cohorts remains an explicit milestone.

---

Roadmap

Phase 1 — Solana launchpad screening

- [x] Build the FastAPI screening service.
- [x] Implement the Solana transaction data adapter.
- [x] Create the normalized wallet-signal contract.
- [x] Implement six explainable screening rules.
- [x] Build connected wallet clustering.
- [x] Return evidence, confidence and coverage information.
- [x] Build the benchmark harness.
- [ ] Validate against a configured testnet RPC.
- [ ] Evaluate independently labeled wallet cohorts.
- [ ] Publish reproducible performance measurements.

Phase 2 — Expanded trust infrastructure

- [ ] Expand historical indexing beyond RPC recent-signature limits.
- [ ] Evaluate attestations and other on-chain features independently.
- [ ] Build campaign-level screening workflows.
- [ ] Introduce screening history and audit trails.
- [ ] Develop analyst review workflows.

Phase 3 — Multi-chain infrastructure

- [ ] Develop a separately implemented EVM signal-provider adapter.
- [ ] Extend normalized wallet signals to additional blockchain ecosystems.
- [ ] Evaluate cross-chain trust and risk signals.
- [ ] Expand integrations with Web3 applications and launchpads.

---

Future Research: Attestations and Machine Learning

CredLayer's architecture is designed to support additional evidence sources over time.

Attestation-based evidence

Future work will independently evaluate whether verifiable attestations can contribute useful trust, reputation, or eligibility evidence.

Attestations will not automatically be treated as proof of wallet independence or Sybil resistance. Issuer authority, schema validity, expiration, and evidence quality must be evaluated.

Machine learning

The existing "models/" directory contains a separate ML prototype.

Machine learning is not part of the current MVP's runtime screening path.

Any future integration will require independently validated data, reproducible evaluation, and evidence that it improves the existing explainable approach.

---

Who CredLayer Is For

Solana Launchpads

Screen participant cohorts and investigate suspicious wallet relationships before making allocation decisions.

Web3 Campaign Operators

Understand wallet behavior across rewards, incentives, and participation campaigns.

Web3 Applications

Integrate explainable wallet-risk signals into their own review workflows.

Blockchain Developers

Build on a provider-neutral wallet-signal architecture and configurable detection framework.

---

Why We Are Building CredLayer

Web3 applications need better ways to understand wallet behavior.

As participation scales, relying solely on wallet counts becomes increasingly insufficient for understanding how independent or coordinated participants may be.

CredLayer is building the infrastructure to make those relationships more visible, explainable, and measurable.

Our approach is straightforward:

Detect observable patterns. Explain the evidence. Communicate uncertainty. Leave decisions to people.

We believe trust infrastructure should not simply tell applications what to think about a wallet. It should show them why.

---

Links and Resources

- Production API: "CredLayer API" (https://credlayer-production-2a8d1c04.up.railway.app/docs)
- Website: "credlayer1.vercel.app" (https://credlayer1.vercel.app)
- GitHub Repository: "github.com/Zakariasisu5/Credlayer" (https://github.com/Zakariasisu5/Credlayer)
- Project Organization: "github.com/credlayer" (https://github.com/credlayer)

---

Disclaimer

CredLayer provides advisory, rule-based wallet screening. Its outputs are not proof of fraud, malicious intent, common ownership, or coordinated control.

Screening quality depends on the availability, history, and parsing coverage of the configured blockchain data provider. Risk scores and confidence information should be interpreted alongside their supporting evidence and stated limitations.

CredLayer does not enforce launchpad decisions, guarantee Sybil detection, or claim unmeasured performance results.

Built for a more transparent and accountable Web3 ecosystem.

CredLayer — Explainable Trust & Risk Infrastructure.
