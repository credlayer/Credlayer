CredLayer

<p align="center">Explainable Trust & Risk Infrastructure for Solana

Identify suspicious wallet relationships. Understand the evidence. Make better participation decisions.

"Website" (https://credlayer1.vercel.app) · "GitHub" (https://github.com/Zakariasisu5/Credlayer) · "API Documentation" (https://credlayer-production-2a8d1c04.up.railway.app/docs) · "Colosseum" (https://colosseum.com/arena/projects/credlayer-1)

</p>---

What is CredLayer?

CredLayer is an open-source trust and risk screening system for Web3 applications.

Its current MVP focuses on Sybil screening for Solana launchpads. It analyzes observable wallet transaction activity, detects potentially coordinated behavior, and produces explainable risk assessments with supporting evidence.

Instead of returning an unexplained risk score, CredLayer helps applications understand:

- What activity was detected.
- Which wallets appear connected.
- Which screening rules were triggered.
- What evidence supports an assessment.
- How much transaction data was available.

CredLayer is an advisory system. It does not automatically ban wallets, reject participants, or make final enforcement decisions. Applications retain control over those decisions.

The Problem

Web3 participation systems often assume that one wallet represents one independent participant.

That assumption is easy to exploit.

A single operator may coordinate multiple wallets to manipulate token distributions, reward campaigns, airdrops, or launchpad allocations.

Traditional wallet checks often fail to reveal relationships between addresses because they evaluate wallets individually rather than examining patterns across groups.

The result: legitimate participants may lose opportunities while coordinated wallet activity goes undetected.

The Solution

CredLayer evaluates wallet behavior across a submitted group of addresses.

It combines observable transaction signals with configurable, explainable rules to identify potential relationships and suspicious patterns.

<details>
<summary><strong>How CredLayer works</strong></summary>1. A launchpad submits a group of Solana wallet addresses.
2. CredLayer retrieves available transaction history through a configured data provider.
3. The backend normalizes transaction information into a provider-neutral data structure.
4. Six screening rules evaluate wallet behavior.
5. Weighted results are calculated and related wallets are grouped.
6. The API returns assessments, evidence, confidence, and data coverage.
7. The launchpad uses the results as an input to its own review process.

</details>---

Architecture

CredLayer separates blockchain data retrieval, signal normalization, risk evaluation, and result generation. This keeps the screening engine independent of a particular RPC provider.

System Architecture

flowchart TB
    A["Launchpad / Web3 Application"]
    B["CredLayer REST API"]
    C["API Key Authentication"]
    D["Request Validation"]
    E["Screening Orchestrator"]

    F["Solana Data Adapter"]
    G["Solana RPC Provider"]
    H["WalletSignals Contract"]

    I["Shared Funding"]
    J["Synchronized Activity"]
    K["Campaign Freshness"]
    L["Repeated Behavior"]
    M["Fan-in / Fan-out"]
    N["Limited History"]

    O["Weighted Risk Aggregation"]
    P["Wallet Assessments"]
    Q["Connected Wallet Clusters"]
    R["Evidence, Confidence & Coverage"]
    S["Advisory Screening Response"]
    T["Application Review"]

    A --> B --> C --> D --> E
    E --> F --> G --> H
    H --> I
    H --> J
    H --> K
    H --> L
    H --> M
    H --> N
    I --> O
    J --> O
    K --> O
    L --> O
    M --> O
    N --> O
    O --> P
    O --> Q
    O --> R
    P --> S
    Q --> S
    R --> S
    S --> T

Architecture Responsibilities

Layer| Responsibility
REST API| Receives screening requests and returns results.
Authentication| Protects access using API keys.
Screening Orchestrator| Coordinates the screening pipeline.
Solana Adapter| Retrieves available blockchain activity.
WalletSignals| Normalizes provider data into a consistent contract.
Screening Rules| Evaluates observable wallet behavior.
Risk Aggregation| Combines configured rule results.
Assessment Engine| Produces wallet assessments and connected clusters.
Response Layer| Returns evidence, confidence, coverage, and limitations.

Screening Data Flow

flowchart TD
    A["Wallet Addresses"]
    B["Transaction Retrieval"]
    C["Signal Normalization"]
    D["Rule Evaluation"]
    E["Weighted Aggregation"]
    F["Assessment Generation"]
    G["Evidence and Coverage"]
    H["API Response"]

    A --> B --> C --> D --> E --> F --> G --> H

The "WalletSignals" contract is an important architectural boundary: blockchain-provider-specific responses are normalized before the screening rules evaluate them.

---

Risk Detection Engine

The current MVP implements six separately weighted and explainable screening rules.

Detection rule| What it evaluates
Shared Funding Source| Wallets receiving funds from a common source.
Synchronized Activity| Similar wallet activity within short time windows.
Campaign Freshness| Recent wallet activity relative to a supplied campaign start.
Repeated Behavior| Repeated program interactions or transaction amounts.
Fan-in / Fan-out| Transfers involving multiple wallets.
Limited History| Insufficient available transaction history.

Understanding the Signals

1. Shared Funding Source

Identifies wallets that receive funds from the same funding address. This can reveal a possible relationship between wallets, but shared funding alone does not establish common ownership.

2. Synchronized Activity

Identifies similar actions occurring within short time windows across multiple wallets. This can indicate coordinated activity.

3. Campaign Freshness

Evaluates wallet activity relative to the campaign start supplied in the request. It helps identify wallets with unusually recent activity in relation to a campaign.

4. Repeated Behavior

Looks for repeated program interactions and transaction amounts across wallets. Similar patterns can be meaningful, but common application usage can also produce similarities.

5. Fan-in / Fan-out

Examines transfer patterns where funds move into or out of multiple wallets. This provides additional context for possible wallet relationships.

6. Limited History

Identifies wallets with insufficient available transaction history. This is a data limitation, not proof of suspicious behavior.

Explainability by Design

A risk assessment should be more than a number.

CredLayer returns supporting evidence and coverage information so that an application can understand the reasons behind an assessment and account for missing data.

---

Current MVP Capabilities

Capability| Status
FastAPI screening endpoint| Implemented
Solana JSON-RPC adapter| Implemented
Provider-neutral WalletSignals contract| Implemented
Six configurable screening rules| Implemented
Weighted rule evaluation| Implemented
Wallet assessments| Implemented
Connected wallet clusters| Implemented
Evidence references| Implemented
Confidence and coverage reporting| Implemented
Optional Redis caching| Supported
API-key authentication| Implemented
Benchmark CLI| Implemented
Standalone ML prototype| Separate from MVP backend

Implemented capabilities do not imply independently validated detection performance.

---

API Integration

CredLayer exposes a REST API for applications that want to screen groups of Solana wallets.

Production API

https://credlayer-production-2a8d1c04.up.railway.app

Interactive Swagger documentation

https://credlayer-production-2a8d1c04.up.railway.app/docs

Main Endpoint

"POST /api/v1/screen"

The endpoint accepts a wallet screening request and returns advisory assessments.

Example Request Structure

The following is an illustrative request. Use the deployed Swagger documentation for the exact required fields and supported options.

{
  "wallets": [
    "WALLET_ADDRESS_1",
    "WALLET_ADDRESS_2",
    "WALLET_ADDRESS_3"
  ]
}

Authentication

The endpoint requires an API key.

Pass the key using the authentication header defined by the backend. Never place production API keys in frontend source code, public repositories, or request bodies.

Screening Response

The response contains screening information such as:

- Wallet-level assessments.
- Connected wallet clusters.
- Triggered risk indicators.
- Supporting evidence.
- Confidence information.
- Data coverage and limitations.
- Aggregate screening counts.

Refer to the live Swagger documentation for the exact response schema.

Error Handling

A failed data-provider request must not be interpreted as a successful low-risk assessment.

For example, "503 SCORING_UNAVAILABLE" indicates that the configured Solana data source is temporarily unavailable. Applications should handle this as a screening failure and retry or defer the review.

---

Benchmarking & Evaluation

CredLayer includes a benchmark CLI for evaluating screening results against labeled wallet datasets.

The benchmark accepts:

- A list of wallet addresses.
- An optional CSV containing wallet labels.
- Screening configuration.

Example Label File

address,label
WALLET_ADDRESS_1,suspicious
WALLET_ADDRESS_2,legitimate
WALLET_ADDRESS_3,suspicious

Benchmark Reporting

The benchmark can produce a JSON report containing:

- Screening configuration.
- Label provenance and quality.
- Data coverage.
- Coverage gaps.
- Evaluation metrics.

Evaluation Standards

CredLayer does not currently claim independently verified detection accuracy, precision, recall, or false-positive rates.

Those claims require a properly labeled evaluation dataset and reproducible testing.

The evaluation process should establish:

1. How wallet labels were obtained.
2. Whether labels were independently verified.
3. Whether the dataset represents realistic launchpad activity.
4. How missing transaction data affects results.
5. Whether the rules generalize to wallets outside the tuning dataset.

The goal is not simply to flag more wallets. It is to identify meaningful patterns while minimizing false positives.

---

Technology Stack

Area| Technology
Backend| Python, FastAPI
Blockchain| Solana
Transaction Data| Solana JSON-RPC
Data Normalization| WalletSignals
Screening| Configurable rule-based engine
Database| PostgreSQL
Caching| Redis (optional)
Frontend| Web application
Benchmarking| Python CLI
Deployment| Railway, Vercel

---

Repository Structure

CredLayer/
│
├── Backend/
│   ├── FastAPI screening service
│   ├── Solana data adapter
│   ├── WalletSignals contract
│   ├── Risk detection rules
│   ├── Tests
│   └── Benchmark CLI
│
├── Frontend/
│   └── Web application
│
├── blockchain/
│   └── Solana programs and SDKs
│
├── models/
│   └── Standalone ML prototype
│
├── docs/
│   └── Backend and protocol specifications
│
└── README.md

The "models/" directory contains a separate ML prototype. It is not imported or used by the current MVP screening backend.

---

Local Development

Requirements

- Python
- Solana RPC provider access
- PostgreSQL
- Screening API key
- Redis (optional)

1. Clone the Repository

git clone https://github.com/Zakariasisu5/Credlayer.git
cd Credlayer

2. Navigate to the Backend

cd Backend

3. Configure the Environment

Create a ".env" file with the required backend settings.

DATABASE_URL=your_postgresql_connection
SOLANA_RPC_URL=your_solana_rpc_endpoint
SCREENING_API_KEY=your_secret_api_key
REDIS_URL=your_redis_connection

Alternatively, configure "HELIUS_API_KEY" instead of "SOLANA_RPC_URL" where supported.

4. Install Dependencies and Run

Follow the backend-specific installation and startup instructions in ""Backend/README.md"" (Backend/README.md).

5. Open the API Documentation

Once the backend is running:

http://localhost:8000/docs

Use Swagger to inspect the endpoint schema and submit test screening requests.

---

Environment Configuration

Variable| Required| Description
"DATABASE_URL"| Yes| PostgreSQL connection string.
"SOLANA_RPC_URL"| One provider option| Solana RPC endpoint.
"HELIUS_API_KEY"| One provider option| Alternative provider credential.
"SCREENING_API_KEY"| Yes| API authentication secret.
"REDIS_URL"| No| Optional Redis connection.

Never commit ".env" files, production API keys, or database credentials.

Use deployment secrets for production configuration.

For complete configuration details, see ""Backend/README.md"" (Backend/README.md).

---

Limitations & Trust Considerations

CredLayer is designed to support better decisions, not replace human judgment or establish identity.

Shared behavior does not prove shared ownership. Multiple legitimate users can interact with the same programs, funding sources, or applications.

Data availability affects results. Screening depends on the configured provider's transaction history and parsed transaction coverage.

Limited history is not guilt. Missing data must be treated as uncertainty rather than proof of malicious activity.

Screening is advisory. CredLayer does not automatically ban or reject wallets.

Performance claims require evidence. Detection metrics should only be published after reproducible evaluation against independently labeled data.

Attestations are not automatically screening signals. Existing attestation-related code must be independently evaluated for issuer trust, schema validity, wallet binding, expiry, and verification before it is used as evidence in the screening pipeline.

---

Roadmap

Current Focus

- Validate the screening pipeline against a configured testnet RPC provider.
- Build an independently labeled wallet evaluation dataset.
- Measure detection performance and false-positive behavior.
- Improve transaction coverage and reliability.

Future Development

- Expanded historical transaction indexing.
- Additional blockchain data adapters.
- Campaign-level screening workflows.
- Analyst review and investigation tools.
- Screening history and auditability.
- Independent evaluation of attestation-based signals.

---

Contributing

We welcome developers, researchers, and Web3 builders interested in improving transparent trust and risk infrastructure.

To contribute:

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Add or update relevant tests.
5. Submit a pull request with a clear explanation.

For major changes, open an issue before implementation.

Repository: https://github.com/Zakariasisu5/Credlayer

---

Project Links

- Website: https://credlayer1.vercel.app
- GitHub Organization: https://github.com/credlayer
- API Documentation: https://credlayer-production-2a8d1c04.up.railway.app/docs
- Colosseum Project: https://colosseum.com/arena/projects/credlayer-1

---

License

See the repository's "LICENSE" file for the applicable licensing terms.

---

<p align="center">CredLayer

Making on-chain trust more transparent, explainable, and measurable.

</p>
