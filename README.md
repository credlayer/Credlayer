<div align="center">CredLayer
Trust and risk intelligence for Solana applications

Understand wallet behavior. Surface risk signals. Make better-informed decisions.



</div><p align="center">
  <img src="credlayer-terminal-demo.svg" alt="CredLayer terminal demo" width="100%" />
</p><p align="center">
  <a href="https://www.youtube.com/watch?v=fuk9uYkh3V8">Watch the project demo</a>
</p>What is CredLayer?
CredLayer is a trust and risk intelligence layer for applications built on Solana. It evaluates publicly observable wallet activity and turns relevant behavioral signals into reputation and risk assessments that applications can use in their own decision-making.

A wallet address identifies an account. It does not explain how that account behaves.

CredLayer is being built to help applications answer a more useful question:
What do we know about this wallet's on-chain behavior, and what evidence supports that assessment?

CredLayer is designed for DeFi protocols, wallets, marketplaces, DAOs, fintech products, and other applications that need wallet-level trust signals.
The problem
On-chain transparency does not automatically create usable trust. Applications can inspect transaction histories, but independently collecting, interpreting, and maintaining that data is expensive and inconsistent.

A wallet's address alone does not tell an application:
- How consistently the wallet has behaved over time.
- Which programs or contracts it has interacted with.
- Whether its activity contains unusual or potentially risky patterns.
- What evidence supports a particular risk assessment.
CredLayer aims to make these signals easier to evaluate and consume without requiring every application to build its own analysis infrastructure.
How it works
At a high level, CredLayer separates off-chain analysis from on-chain recordkeeping:
1. Wallet input — an application or user submits a public Solana wallet address.
2. Data collection — the backend retrieves relevant public on-chain activity through blockchain data integrations.
3. Behavioral analysis — the analysis layer evaluates available activity and derives risk and reputation signals.
4. Assessment — CredLayer produces a structured result with a score or classification and supporting evidence.
5. On-chain attestation — where enabled, an authorized CredLayer reporter submits an assessment to the Solana program. The program checks reporter permissions and records the submitted information.
The Solana program does not independently inspect transaction history or detect suspicious behavior. Detection and assessment happen off-chain; the program provides permissioned, verifiable recordkeeping.
High-level architecture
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
        PROGRAM["CredLayer Solana program"]
    end

    USER --> UI
    APP --> API
    UI --> API
    API --> ANALYSIS
    ANALYSIS --> PROVIDER
    PROVIDER --> SOLANA
    ANALYSIS --> STORE
    API --> STORE
    ANALYSIS -->|"Assessment for authorized submission"| REPORTER["Authorized reporter"]
    REPORTER --> PROGRAM
    PROGRAM --> SOLANA
    API -->|"Read assessment / status"| SOLANA
    API --> UI
```
Architecture responsibilities
Component	Responsibility
Web application	Wallet connection, wallet lookup, and presentation of assessments.
Backend API	Handles application requests, coordinates analysis, and manages application data.
Solana data integration	Retrieves public blockchain activity required for wallet analysis.
Analysis layer	Evaluates behavioral signals and produces reputation or risk assessments off-chain.
Database	Stores application records and supporting data required by the service.
Authorized reporter	Submits approved assessments to the Solana program when on-chain recording is enabled.
Solana program	Enforces reporter permissions and records submitted attestations on-chain.


On-chain and off-chain responsibilities
```mermaid
flowchart LR
    subgraph OffChain["Off-chain"]
        DATA["Wallet activity"]
        ENGINE["Analysis and risk evaluation"]
        RESULT["Assessment + evidence"]
        DATA --> ENGINE --> RESULT
    end

    subgraph OnChain["Solana"]
        AUTH["Reporter authorization"]
        RECORD["Assessment record"]
        AUTH --> RECORD
    end

    RESULT -->|"Authorized submission"| AUTH
```
This separation is intentional: the analysis service interprets activity, while the smart contract enforces who may publish an assessment and preserves the submitted record. An on-chain record should not be interpreted as proof that the underlying assessment is infallible.
Core capabilities
Wallet reputation signals
CredLayer is designed to evaluate wallet behavior using relevant public activity, including:
- Wallet history and activity patterns.
- Transaction frequency and behavioral consistency.
- Program and contract interactions.
- Asset and transaction activity.
- Risk indicators associated with observed behavior.
The signals available for a given wallet depend on the data that can be reliably retrieved and evaluated.
Explainable risk assessments
A useful trust signal should be more than a number. CredLayer aims to return an assessment with supporting signals so that an integrating application can understand why a wallet received a particular result.

Scores and classifications are decision-support signals. They are not guarantees that a wallet is safe, honest, or creditworthy.
Solana-based attestations
CredLayer's Solana program provides an on-chain recordkeeping layer for assessments submitted by authorized reporters. The program is responsible for permission checks and recording; it is not the wallet-analysis engine.
Integration-oriented design
CredLayer is being developed as reusable infrastructure. The longer-term direction is to let applications consume wallet assessments through documented interfaces rather than recreate the analysis pipeline themselves.
Reputation assessment model
The assessment process is organized around observable signal groups:
Signal group	Example inputs
Wallet history	Wallet age, activity history, consistency over time
Transaction behavior	Frequency, transaction patterns, counterparties
Program interactions	Interactions with known programs and contracts
Risk indicators	Unusual activity and other configured risk signals


The assessment should preserve the distinction between observed facts, derived signals, and the resulting score or classification. Missing data should not silently be treated as evidence of either trustworthiness or risk.

MVP scope: the initial product should prioritize a reliable, explainable analysis pipeline and verifiable Solana integration. A separate machine-learning model is not a dependency for the current MVP; model-based analysis can be evaluated as a later enhancement once the data and baseline assessment process are validated.
Intended use cases
Segment	Example use
DeFi protocols	Add wallet risk context to protocol-specific decisions.
Wallets and marketplaces	Display reputation signals before interactions.
DAOs and communities	Review wallet activity when applying participation rules.
Fintech and credit products	Use on-chain behavioral signals as one input among other checks.
Agent-based applications	Give autonomous systems structured trust signals before an interaction.


CredLayer does not make lending, access, or eligibility decisions on behalf of integrating applications. Those applications remain responsible for their own policies and decisions.
Technology
The original project specification identifies the following technologies. Confirm each item against the current implementation before treating it as a deployed dependency.
Layer	Technologies identified
Frontend	Next.js, React, TypeScript, Tailwind CSS
Backend	Python, FastAPI, PostgreSQL / Supabase
Blockchain	Solana, Rust
Blockchain data	Helius
Infrastructure	Vercel, Railway, Docker, GitHub Actions


Machine-learning models and a dedicated AI inference service are not required for the current MVP scope.
Security and trust boundaries
CredLayer is designed as a non-custodial system.
- CredLayer should never request or store a user's seed phrase or private key.
- Public wallet analysis should use public addresses and publicly available blockchain data.
- Wallet signatures should only be requested when a feature needs to verify wallet ownership.
- Only authorized reporters should be able to submit assessments to the Solana program.
- Integrating applications should treat assessments as decision-support data, not absolute guarantees.
Important: an on-chain attestation proves that an authorized reporter submitted a record under the program's rules. It does not, by itself, prove that the off-chain analysis was correct.
Repository structure
The repository has been described using the following logical areas. Directory names and contents may differ in the current branch; use the actual repository tree as the source of truth.
credlayer/
├── Frontend/       # Web application and wallet-facing experience
├── Backend/        # API, application services, and persistence
├── blockchain/     # Solana program and blockchain integrations
├── docs/           # Technical and integration documentation
└── README.md
Getting started
The exact setup commands depend on the current repository layout and environment configuration. The steps below reflect the setup documented in the supplied project README; verify paths and scripts against the branch you are using.
Prerequisites
- Node.js 18 or later
- Python 3.12 and uv (if using the documented Python backend)
- A Supabase project / PostgreSQL database
- Solana CLI and the relevant Rust toolchain (for program development)
1. Clone the repository
git clone <repository-url>
cd credlayer
2. Configure and run the backend
Create the required environment file and configure the database connection and blockchain data-provider credentials. The previous setup guide references Backend/SUPABASE_SETUP.md; follow it if that file exists in your branch.
cd Backend
uv sync
uv run alembic upgrade head
uv run uvicorn credlayer.main:app --port 8000 --reload
3. Configure and run the frontend
In a separate terminal:
cd Frontend
npm install
npm run dev
Configure the frontend environment variables using the example environment file supplied by the repository. Do not commit secrets or production credentials.
4. Blockchain development
The Solana program has its own build and deployment requirements. Follow the instructions and program configuration in the blockchain/ directory. Verify the configured program ID and target cluster before submitting transactions.
Project status
CredLayer is being developed as a Solana-focused trust and risk infrastructure MVP. The priority is to make the core path dependable: wallet data retrieval, explainable off-chain assessment, backend/frontend integration, and permissioned on-chain attestations.
Area	Direction
Wallet analysis	Core MVP capability
Explainable risk signals	Core MVP capability
Solana program and authorized reporting	Core blockchain capability
Public developer API and SDKs	Publish only when implementation and documentation are ready
Machine-learning model	Deferred; not required for the current MVP
Multi-chain support	Future direction


Do not interpret this table as a claim that every capability is already deployed. Refer to the code and release notes for the current implementation status.
Roadmap
- [ ] Stabilize wallet data ingestion and analysis.
- [ ] Make assessment outputs explainable and consistent.
- [ ] Complete and verify frontend-to-backend integration.
- [ ] Verify authorized reporter permissions and on-chain record flows.
- [ ] Add integration documentation and tested API examples.
- [ ] Evaluate model-based analysis after the MVP baseline is validated.
- [ ] Explore additional chain adapters and portable reputation.
Contributing
Contributions are welcome from developers and researchers interested in wallet intelligence, risk analysis, Solana development, and developer infrastructure.

Before starting a substantial change:
1. Review the existing implementation and open issues.
2. Describe the problem the change solves.
3. Keep analysis, API, and on-chain responsibilities clearly separated.
4. Include tests or reproducible verification steps where possible.
5. Avoid committing secrets, private keys, seed phrases, or production credentials.
License
CredLayer is released under the MIT License.
