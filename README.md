CredLayer

Explainable Trust and Risk Screening for Solana Applications

CredLayer is an open-source trust and risk screening system designed to help Web3 applications identify potentially suspicious wallet activity.

The current MVP focuses on Solana launchpad Sybil screening. It analyzes wallet transaction activity using configurable, explainable rules and returns advisory assessments, connected wallet clusters, and supporting evidence.

CredLayer does not automatically ban wallets or make enforcement decisions. It provides information that launchpads and other applications can use during their review process.

---

Table of Contents

- "Overview" (#overview)
- "The Problem" (#the-problem)
- "Our Approach" (#our-approach)
- "Architecture" (#architecture)
- "Screening Workflow" (#screening-workflow)
- "Risk Detection Rules" (#risk-detection-rules)
- "Key Features" (#key-features)
- "API Reference" (#api-reference)
- "Benchmarking and Evaluation" (#benchmarking-and-evaluation)
- "Technology Stack" (#technology-stack)
- "Repository Structure" (#repository-structure)
- "Getting Started" (#getting-started)
- "Environment Variables" (#environment-variables)
- "Limitations" (#limitations)
- "Roadmap" (#roadmap)
- "Contributing" (#contributing)
- "License" (#license)

---

Overview

Web3 applications often struggle to distinguish genuine participants from coordinated or automated wallet activity.

CredLayer provides an explainable screening layer that evaluates wallet behavior using observable on-chain signals.

The current MVP:

- Retrieves recent Solana transaction activity.
- Normalizes transaction data into a provider-neutral signal format.
- Evaluates six configurable risk rules.
- Identifies potentially connected wallets.
- Produces evidence-backed wallet assessments.
- Reports confidence, data coverage, and screening limitations.
- Provides a benchmark command for evaluating results against labeled wallet data.

Important: CredLayer provides advisory screening results. Final decisions remain with the application using the API.

---

The Problem

Wallet-based participation systems can be manipulated through coordinated activity.

Examples include:

- Multiple wallets funded by the same source.
- Wallets performing similar actions within short time windows.
- Newly active wallets appearing around a campaign.
- Repeated transaction patterns across different wallets.
- Coordinated transfers between groups of wallets.

When applications rely only on wallet addresses or simple participation limits, these patterns can be difficult to identify.

The result can be unfair token distribution, manipulated campaigns, and reduced trust in Web3 participation systems.

Our Approach

CredLayer analyzes observable wallet behavior and produces explainable risk signals.

Instead of returning only a score, it provides supporting evidence that helps an analyst understand why a wallet or group of wallets was flagged.

The system follows four main stages:

1. Data collection: Retrieve available wallet transaction history from a configured Solana data provider.
2. Signal normalization: Convert retrieved data into a consistent internal format.
3. Risk analysis: Evaluate wallet activity using configurable screening rules.
4. Assessment: Return risk indicators, evidence, confidence, and coverage information.

---

Architecture

The current MVP uses a modular backend architecture. The screening service retrieves transaction data through a Solana adapter, normalizes it, evaluates the configured rules, and returns advisory results.

High-Level Architecture

flowchart TB
    A["Launchpad / Web3 App"]
    B["CredLayer API"]
    C["API Key Authentication"]
    D["Request Validation"]
    E["Screening Orchestrator"]
    F["Solana Data Adapter"]
    G["Solana RPC Provider"]
    H["WalletSignals"]
    I["Risk Detection Rules"]
    J["Risk Aggregation"]
    K["Wallet Assessments"]
    L["Connected Clusters"]
    M["Evidence and Coverage"]
    N["Advisory API Response"]
    O["Launchpad Review"]

    A --> B
    B --> C
    C --> D
    D --> E
    E --> F
    F --> G
    G --> H
    H --> I
    I --> J
    J --> K
    J --> L
    J --> M
    K --> N
    L --> N
    M --> N
    N --> O

Architecture Components

Component| Responsibility
Launchpad / Web3 App| Submits wallet screening requests.
CredLayer API| Exposes the screening endpoint.
Authentication| Protects API access using API keys.
Request Validation| Checks incoming screening requests.
Screening Orchestrator| Coordinates the screening process.
Solana Data Adapter| Retrieves and normalizes blockchain data.
WalletSignals| Provides a provider-neutral data contract.
Risk Detection Rules| Evaluates observable wallet behavior.
Risk Aggregation| Combines weighted rule results.
API Response| Returns assessments and supporting evidence.

Data Architecture

CredLayer separates data retrieval from risk evaluation.

flowchart TB
    A["Solana JSON-RPC"]
    B["Transaction History"]
    C["Solana Adapter"]
    D["WalletSignals Contract"]
    E["Screening Rules"]
    F["Risk Assessment"]

    A --> B --> C --> D --> E --> F

This separation makes it possible to introduce additional data providers without coupling the screening rules to a specific provider's response format.

---

Screening Workflow

A screening request moves through the following process:

flowchart TD
    A["Receive Wallet List"]
    B["Validate Request"]
    C["Authenticate API Key"]
    D["Fetch Wallet Activity"]
    E["Normalize Signals"]
    F["Evaluate Risk Rules"]
    G["Calculate Weighted Results"]
    H["Build Wallet Assessments"]
    I["Identify Connected Clusters"]
    J["Attach Evidence and Coverage"]
    K["Return Advisory Results"]
    L["Application Reviews Results"]

    A --> B --> C --> D
    D --> E --> F --> G
    G --> H
    G --> I
    H --> J
    I --> J
    J --> K --> L

Workflow Explanation

1. A launchpad submits a list of wallet addresses.
2. The API validates the request and authenticates the caller.
3. The backend retrieves available transaction history.
4. Retrieved activity is normalized into "WalletSignals".
5. The screening engine evaluates the configured rules.
6. Rule results are combined using their configured weights.
7. Wallet assessments and connected clusters are generated.
8. Evidence, confidence, coverage, and limitations are included.
9. The API returns the results to the requesting application.
10. The application reviews the results and makes its own decision.

---

Risk Detection Rules

The MVP uses six separately weighted and explainable rules.

Rule| What it examines
Shared Funding Source| Wallets funded by the same source.
Synchronized Activity| Similar wallet activity occurring within short time windows.
Campaign Freshness| Wallet activity that is recent relative to a supplied campaign start.
Repeated Behavior| Repeated program interactions or transaction amounts.
Fan-in / Fan-out| Transfer patterns involving multiple wallets.
Limited History| Wallets with insufficient transaction history for reliable assessment.

1. Shared Funding Source

Identifies wallets that receive funds from the same funding source.

A shared funding source may indicate a relationship between wallets, but it does not independently prove coordinated or malicious behavior.

2. Synchronized Activity

Examines whether multiple wallets perform similar actions within a short time window.

Closely synchronized activity can be a useful indicator of coordination.

3. Campaign Freshness

Evaluates wallet activity relative to the campaign start time supplied in the screening request.

This helps identify wallets whose observed activity is unusually recent in relation to a campaign.

4. Repeated Behavior

Looks for repeated program interactions and transaction amounts across wallets.

Repeated patterns can help identify similar activity, but legitimate users may also interact with the same programs.

5. Fan-in / Fan-out

Examines transfer patterns where funds move into or out of multiple wallets.

These patterns can provide additional context when evaluating possible wallet relationships.

6. Limited History

Identifies wallets with insufficient available transaction history.

Limited history should be treated as a coverage limitation, not automatic proof of suspicious behavior.

---

Key Features

Explainable Screening

Risk assessments include supporting evidence rather than relying exclusively on an unexplained score.

Wallet Relationship Analysis

Identifies connected wallet clusters based on the evaluated signals.

Configurable Risk Rules

Uses separately weighted rules that can be configured for different screening requirements.

Provider-Neutral Data Contract

Uses a "WalletSignals" contract to separate blockchain data retrieval from risk evaluation.

Coverage and Confidence Reporting

Reports the available data coverage and limitations that affect an assessment.

Benchmarking Support

Includes a benchmark CLI for evaluating screening results against labeled wallet datasets.

Optional Redis Caching

Supports Redis as an optional caching layer.

API-Key Authentication

Protects screening access using API keys.

---

API Reference

The main screening endpoint is:

"POST /api/v1/screen"

Production API:

https://credlayer-production-2a8d1c04.up.railway.app

Interactive API documentation:

https://credlayer-production-2a8d1c04.up.railway.app/docs

Authentication

The screening endpoint requires an API key.

Pass the key using the authentication header configured by the backend. Do not include API keys in request bodies or expose them in frontend code.

Example Request

The following illustrates the request structure. Confirm the exact field names and supported thresholds against the deployed Swagger documentation.

{
  "wallets": [
    "WALLET_ADDRESS_1",
    "WALLET_ADDRESS_2",
    "WALLET_ADDRESS_3"
  ],
  "campaign_start": "2026-12-01T00:00:00Z"
}

Response

The screening response provides information such as:

- Wallet assessments.
- Connected wallet clusters.
- Risk indicators.
- Supporting evidence.
- Confidence information.
- Data coverage.
- Screening limitations.
- Summary counts.

The exact response schema is defined by the deployed API documentation.

Important API Behavior

If the configured Solana data source is unavailable, the screening service may return a "503 SCORING_UNAVAILABLE" response.

This is an availability failure, not a successful screening result. Applications should not interpret it as a low-risk assessment.

---

Benchmarking and Evaluation

CredLayer includes a benchmark CLI for evaluating screening results against labeled wallet data.

The benchmark accepts:

- A wallet list.
- An optional CSV file containing wallet labels.
- Screening configuration.

The optional CSV uses this format:

address,label
WALLET_ADDRESS_1,suspicious
WALLET_ADDRESS_2,legitimate
WALLET_ADDRESS_3,suspicious

The benchmark report can include:

- Configuration used.
- Label provenance and quality.
- Available data coverage.
- Coverage gaps.
- Evaluation metrics.
- Results in JSON format.

Evaluation Principles

CredLayer does not currently claim a verified detection accuracy or false-positive rate.

Reliable performance measurements require:

1. A sufficiently sized wallet dataset.
2. Independently established labels.
3. A documented labeling methodology.
4. Reproducible screening runs.
5. Evaluation against wallets not used to tune the rules.

Performance claims should only be published after those measurements have been completed.

---

Technology Stack

Layer| Technology
Backend API| Python, FastAPI
Blockchain| Solana
Data Retrieval| Solana JSON-RPC
Data Normalization| WalletSignals contract
Risk Analysis| Configurable rule-based screening
Database| PostgreSQL
Caching| Redis (optional)
Frontend| Web application
Benchmarking| Python CLI
Deployment| Railway and Vercel

---

Repository Structure

CredLayer/
│
├── Backend/
│   ├── API and screening service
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

Note: The "models/" directory contains a separate ML prototype. The current MVP backend does not import or depend on this model.

---

Getting Started

Prerequisites

Before running the backend, ensure you have:

- Python installed.
- Access to a Solana RPC provider.
- PostgreSQL configured.
- An API key for screening access.
- Redis, if you want to enable optional caching.

1. Clone the Repository

git clone https://github.com/Zakariasisu5/Credlayer.git

cd Credlayer

2. Navigate to the Backend

cd Backend

3. Create a Virtual Environment

python -m venv venv

Activate it:

Windows

venv\Scripts\activate

Linux / macOS

source venv/bin/activate

4. Install Dependencies

Use the dependency installation instructions and files provided in "Backend/README.md".

5. Configure Environment Variables

Create a ".env" file using the configuration described below.

6. Start the Backend

Follow the run command documented in "Backend/README.md".

7. Open the API Documentation

Once the backend is running, open:

http://localhost:8000/docs

Use the interactive Swagger documentation to inspect the endpoint schema and test screening requests.

---

Environment Variables

The backend uses the following configuration:

Variable| Purpose
"DATABASE_URL"| PostgreSQL connection string.
"SOLANA_RPC_URL"| Solana RPC endpoint.
"HELIUS_API_KEY"| Alternative Solana provider credential.
"SCREENING_API_KEY"| API authentication secret.
"REDIS_URL"| Optional Redis connection string.

Configure either "SOLANA_RPC_URL" or "HELIUS_API_KEY" for the Solana data source.

Example:

DATABASE_URL=your_postgresql_connection
SOLANA_RPC_URL=your_solana_rpc_endpoint
SCREENING_API_KEY=your_secret_api_key
REDIS_URL=your_redis_connection

Alternatively, configure "HELIUS_API_KEY" instead of "SOLANA_RPC_URL" where supported.

Security: Never commit ".env" files, private credentials, or production API keys to GitHub. Use your deployment platform's secret management.

For complete backend-specific configuration, consult "Backend/README.md".

---

Limitations

CredLayer's current MVP has important limitations.

Transaction Data Availability

Screening quality depends on the configured RPC provider, available transaction history, and parsed transaction coverage.

No Guaranteed Detection

A shared funding source or similar transaction pattern does not automatically prove that wallets are controlled by the same person.

No Automatic Enforcement

CredLayer provides advisory results. It does not automatically ban wallets or reject participants.

No Verified Accuracy Claim

The system does not publish an independently verified accuracy, precision, recall, or false-positive rate at this stage.

Attestation Integration

Existing attestation-related code is separate from the core transaction-screening workflow unless explicitly connected and verified. Attestations should only become screening evidence after their issuer, schema, wallet binding, validity, and verification process are established.

ML Prototype Separation

The existing ML prototype is not part of the current screening service. The MVP's risk decisions are based on configurable rules.

---

Roadmap

Current MVP

- [x] FastAPI screening service.
- [x] Solana JSON-RPC adapter.
- [x] Provider-neutral WalletSignals contract.
- [x] Six explainable screening rules.
- [x] Weighted risk evaluation.
- [x] Wallet assessments and connected clusters.
- [x] Evidence, confidence, and coverage reporting.
- [x] Optional Redis caching.
- [x] Benchmark CLI.
- [x] Standalone ML prototype separated from the MVP backend.

Next Steps

- [ ] Validate screening against a configured testnet RPC provider.
- [ ] Build an independently labeled wallet evaluation dataset.
- [ ] Publish reproducible benchmark results.
- [ ] Improve historical transaction coverage.
- [ ] Evaluate attestation signals independently.
- [ ] Expand analyst review and campaign workflows.
- [ ] Evaluate additional blockchain data adapters.
- [ ] Improve screening history and auditability.

---

Contributing

Contributions, feedback, and technical discussions are welcome.

If you want to contribute:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Add or update tests where appropriate.
5. Submit a pull request describing the changes.

For major changes, open an issue first to discuss the proposed implementation.

Repository:

https://github.com/Zakariasisu5/Credlayer

---

Project Links

- Website: https://credlayer1.vercel.app
- GitHub: https://github.com/Zakariasisu5/Credlayer
- GitHub Organization: https://github.com/credlayer
- API Documentation: https://credlayer-production-2a8d1c04.up.railway.app/docs
- Colosseum Project: https://colosseum.com/arena/projects/credlayer-1

---

License

See the repository's "LICENSE" file for the applicable licensing terms.

---

CredLayer — Building explainable trust infrastructure for Web3.
