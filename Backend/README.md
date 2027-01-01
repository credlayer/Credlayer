# CredLayer Backend

FastAPI backend for explainable, rule-based Solana launchpad Sybil screening. Scoring runs in-process over normalized `WalletSignals`; the standalone `models/` code is not imported or required at runtime.

## Configure and run

Requires Python 3.12+ and [uv](https://docs.astral.sh/uv/).

```bash
cd Backend
uv sync
```

### Database Setup

#### Option A: Supabase PostgreSQL (Recommended)

1. **Create a Supabase project** at [supabase.com](https://supabase.com)

2. **Get your connection details:**
   - Go to Project Settings → Database
   - Copy the **Direct Connection** string (port 5432, NOT the pooler)
   - Important: Use direct connection for Railway/long-running containers

3. **Create the schema:**
   - For a fresh project or an existing database, run the additive
     `Backend/scripts/supabase_launchpad_integration.sql` in the Supabase SQL Editor.
   - For a database already managed by Alembic, use `uv run alembic upgrade head`.
   - `Backend/supabase_setup.sql` drops and recreates the entire `public` schema; never
     run it on a database with data to preserve.

4. **Configure `.env`:**
   ```bash
   cp .env.example .env
   ```
   
   Update `DATABASE_URL` in `.env`:
   ```env
   # Use Direct Connection (port 5432) for Railway/containers
   DATABASE_URL=postgresql+asyncpg://postgres:YOUR_PASSWORD@db.xxx.supabase.co:5432/postgres
   ```

5. **Verify setup:**
   ```bash
   # Run migrations (should show "already at head" since tables exist)
   uv run alembic upgrade head
   
   # Or check schema
   python scripts/check_migrations.py
   ```

**Important Notes:**
- ✅ **Direct connection (port 5432)** - for Railway, Docker, local dev
- ❌ **Transaction pooler (port 6543)** - only for serverless functions
- The additive SQL creates the current backend tables without removing existing data.
- Apply future schema changes with reviewed Alembic migrations; do not assume production
  deployment automatically migrates the database.

#### Option B: Local PostgreSQL with Docker
```bash
docker compose up postgres redis -d
```
Then use the default `.env.example` configuration.

### Run the Backend Gateway (Port 8000)
```bash
uv run uvicorn credlayer.main:app --port 8000 --reload
```

---

The screening engine runs in-process over the provider-neutral Solana data adapter. The
separate `models/` directory is not imported or required by this API.

---

Startup logs missing required configuration names without values. `/readyz` reports database,
Solana evidence-source, and Redis status; Redis may be `disabled`. Screening returns HTTP 503
with stable code `SCORING_UNAVAILABLE` when no configured evidence source can produce a result.

### Liveness & Readiness Probes
```bash
# Liveness (no external dependencies)
curl -s http://localhost:8000/healthz | python3 -m json.tool

# Readiness (pings Postgres and optionally Redis)
curl -s http://localhost:8000/readyz | python3 -m json.tool
```

Expected response:
```json
{
  "status": "ok",
  "checks": {
    "database": "ok",
    "redis": "not_configured"
  }
}
```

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

**Note:** Redis is optional. The backend will start without it and report `"redis": "not_configured"` in health checks.

---

## Tests

### View Current Status
```bash
# Check migration version
uv run alembic current

# View migration history
uv run alembic history

# Verify schema matches migrations
python scripts/check_migrations.py
```

### Create New Migrations
```bash
# Auto-generate migration from model changes
uv run alembic revision --autogenerate -m "add_new_table"

# Review generated file in migrations/versions/
# Edit if needed, then apply:
uv run alembic upgrade head
```

### Apply Migrations
```bash
# Upgrade to latest
uv run alembic upgrade head

# Upgrade one version
uv run alembic upgrade +1

# Downgrade one version
uv run alembic downgrade -1
```

### Supabase SQL Integration

For a fresh Supabase project or an existing database, open the SQL Editor and run:

```text
Backend/scripts/supabase_launchpad_integration.sql
```

The script is additive and does not drop the public schema or existing data. It creates
the current auth, campaign, screening-history, and idempotency tables and enables RLS on
backend-managed tables. Use the FastAPI service with the Supabase PostgreSQL connection,
not browser-side Supabase access.

For an existing database already managed by Alembic, apply the migrations:

```bash
cd Backend
uv run alembic upgrade head
```

`supabase_setup.sql` is a destructive schema reset script. Do not run it where existing
data must be preserved. The Developer Dashboard and API Keys pages require only:

```text
Backend/scripts/supabase_developer_page.sql
```

### Troubleshooting Migrations

If you see "column does not exist" errors:

1. **Check schema:**
   ```bash
   python scripts/check_migrations.py
   ```

2. **Verify Supabase tables:**
   - Run `scripts/verify_schema.sql` in Supabase SQL Editor
   - Or check in Supabase Table Editor

3. **Reset if needed (destroys data):**
   ```bash
   # Local only
   ./scripts/reset_and_migrate.sh
   
   # Supabase: run scripts/railway_reset_db.sql in SQL Editor
   ```

---

## 7. Railway Deployment

### Quick Deploy

1. **Connect GitHub repo** to Railway
2. **Set environment variables:**
   ```env
   DATABASE_URL=postgresql+asyncpg://postgres:password@db.xxx.supabase.co:5432/postgres
   ENVIRONMENT=production
   CORS_ORIGINS=["https://your-frontend.vercel.app"]
   ```
3. **Deploy** - follow the reviewed migration process for your environment before deploying.

### Important: Use Direct Connection

Railway deployments MUST use Supabase **Direct Connection** (port 5432):
- ✅ `db.xxx.supabase.co:5432` - Direct connection
- ❌ `aws-x-xx.pooler.supabase.com:6543` - Transaction pooler (don't use)

The transaction pooler is only for serverless functions, not containers.

### Deployment Troubleshooting

See the repository deployment configuration and migration scripts in this directory.

---

## 8. Project Structure

```
Backend/
├── src/credlayer/
│   ├── api/
│   │   ├── v1/          # API endpoints (models defined inline)
│   │   │   ├── activity.py
│   │   │   ├── agents.py
│   │   │   ├── api_keys.py
│   │   │   ├── connections.py
│   │   │   ├── credentials.py
│   │   │   ├── request_logs.py
│   │   │   ├── scores.py
│   │   │   ├── settings.py
│   │   │   └── webhooks.py
│   │   ├── deps.py      # FastAPI dependencies
│   │   ├── envelope.py  # Response wrapper
│   │   ├── errors.py    # Error handling
│   │   ├── health.py    # Health check endpoints
│   │   └── router.py    # Main API router
│   ├── cache/
│   │   └── redis.py     # Redis client (optional)
│   ├── core/
│   │   ├── config.py    # Settings & environment
│   │   ├── errors.py    # Core exceptions
│   │   └── logging.py   # Structured logging
│   ├── db/
│   │   ├── base.py      # SQLAlchemy base
│   │   └── session.py   # Database session management
│   ├── schemas/
│   │   └── common.py    # Shared Pydantic models
│   └── main.py          # FastAPI application entry
├── migrations/          # Alembic migrations
│   └── versions/
│       ├── 001_create_credentials_table.py
│       ├── 002_create_connections_table.py
│       ├── 003_create_agents_tables.py
│       ├── 004_create_activity_table.py
│       ├── 005_create_settings_table.py
│       ├── 006_create_api_keys_table.py
│       └── 007_create_webhooks_request_logs_tables.py
├── scripts/             # Utility scripts
│   ├── check_migrations.py      # Verify schema
│   ├── safe_migrate.py          # Smart migration helper
│   ├── verify_schema.sql        # Manual SQL check
│   └── railway_reset_db.sql     # Database reset for Railway
├── tests/               # Test suite
├── .env.example         # Environment template
├── alembic.ini          # Alembic configuration
├── docker-compose.yml   # Local services
├── Dockerfile           # Production container
├── pyproject.toml       # Python dependencies
├── supabase_setup.sql   # Destructive local/reset setup; never use on retained data
└── README.md            # This file
```

---

## 9. Database Schema

The schema includes the original application tables plus API keys, SIWS nonce/session
records, campaign wallets, screening runs, review history, and idempotency records.

| Table | Description |
|-------|-------------|
| `credentials` | Wallet attestations and credentials |
| `connections` | Trust graph connections |
| `agents` | AI agents |
| `agent_executions` | Agent execution history |
| `activity` | Event audit log |
| `settings` | User preferences |
| `api_keys` | Developer API keys |
| `webhooks` | Webhook subscriptions |
| `request_logs` | API request logs |
| `auth_nonces`, `auth_sessions` | One-time wallet challenges and short-lived sessions |
| `campaigns`, `campaign_wallets` | Owner-scoped launchpad campaigns and submissions |
| `screening_runs`, `campaign_wallet_reviews` | Automated screening history and human review audit |
| `idempotency_keys` | Stored idempotency responses |
| `alembic_version` | Migration tracking |

---

## 10. Environment Variables

### Required
```env
DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/db
ENVIRONMENT=development|production
# Configure one of SOLANA_RPC_URL or HELIUS_API_KEY for transaction evidence.
```

### Optional
```env
# Redis (optional - app works without it)
REDIS_URL=redis://localhost:6379/0

# API Configuration
API_V1_PREFIX=/api/v1
LOG_LEVEL=INFO
CORS_ORIGINS=["http://localhost:3000"]

# Optional read-only SAS attestation verification
RELAYER_URL=https://<relayer-host>
RELAYER_API_KEY=<server-side-secret>
```

---

## 11. Tests

```bash
uv run pytest
# or
PYTHONPATH=src python3 -m unittest discover -s tests -p "test_*.py"
```

---

## 12. Helpful Resources

- **Deployment:** `railway.toml` and `Dockerfile`
- **Database checks:** `scripts/check_migrations.py`
- **Migration safety:** Use `scripts/safe_migrate.py` only for the intended database
- **Scripts:** `scripts/README.md`
- **API Spec:** `docs/backend-ai-specification.md`
- **Supabase setup:** Treat `supabase_setup.sql` as a destructive reset artifact; do not run it against retained data

---

## 13. Launchpad Campaign APIs

Campaign APIs are tenant-scoped through the existing API-key owner wallet:

- `POST /api/v1/campaigns`
- `GET /api/v1/campaigns`
- `GET /api/v1/campaigns/{campaign_id}`
- `POST /api/v1/campaigns/{campaign_id}/wallets/import`
- `GET /api/v1/campaigns/{campaign_id}/wallets`
- `POST /api/v1/campaigns/{campaign_id}/screening/run`
- `PATCH /api/v1/campaigns/{campaign_id}/wallets/{wallet_id}/review`
- `GET /api/v1/campaigns/{campaign_id}/export`
- `GET /api/v1/campaigns/{campaign_id}/export.csv`
- `PATCH /api/v1/campaigns/{campaign_id}/wallets/{wallet_id}/review` (wallet session; append-only review history)

Send the key as `Authorization: Bearer <key>` or `X-API-Key: <key>`. The screening run does not fabricate results: if configured evidence sources are unavailable,
it records an unavailable run and leaves wallet assessments unknown. A review is an operator
decision stored separately from automated screening evidence.

Apply the campaign migration with:

```bash
uv run alembic upgrade head
```

## 14. Common Issues

### "Column does not exist" errors
Schema mismatch. Run `scripts/check_migrations.py` and review migrations before applying any change.

### "Network is unreachable" on Railway
Check DATABASE_URL uses direct connection (port 5432, not 6543).

### Redis connection errors
Redis is optional. Set `REDIS_URL` or leave empty - app will work without it.

### Prepared statement errors
Use direct connection, not transaction pooler. Or add `?prepared_statement_cache_size=0` to DATABASE_URL.

---

**Need Help?** Check the documentation files in `Backend/` or run diagnostic scripts in `Backend/scripts/`.


## Authentication

The console obtains a one-time challenge from `POST /api/v1/auth/nonce`, signs the exact
returned message with the connected Solana wallet, and submits the wallet, nonce, message,
and base64 signature to `POST /api/v1/auth/verify`. The backend validates the allowlisted
Origin and signature, consumes the nonce once, and sets a short-lived HttpOnly session
cookie. `GET /api/v1/auth/me` reports the session; `DELETE /api/v1/auth/session` revokes it.

API-key creation, listing, and revocation require that session. The key owner is taken from
the authenticated wallet, not supplied by the caller. The full API key is returned only
once. Use the resulting key in `X-API-Key` or `Authorization: Bearer <key>` for integration
screening and campaign APIs. `/healthz` and `/readyz` remain public.

Swagger: open `/docs`, click **Authorize**, paste the key once into `ApiKeyAuth`, then
use **Try it out**. cURL:

```bash
curl -X POST "$API_URL/api/v1/screen" -H "X-API-Key: $CREDLAYER_API_KEY" \
  -H "Content-Type: application/json" -d '{"wallets": ["<solana address>"]}'
```

## SAS attestation evidence in screening

`POST /api/v1/screen` also reads existing Solana Attestation Service attestations through the
relayer's read-only `GET /api/v1/attestations/:wallet` (no attestations are issued while screening).
Set `RELAYER_URL` and `RELAYER_API_KEY` on the API service. On the relayer, set `CREDENTIAL_PDA`,
`SCHEMA_PDA` and an issuer allow-list (`ATTESTATION_ISSUERS`, `ISSUER_PUBLIC_KEY`, or the existing
`ISSUER_PRIVATE_KEY`); without an issuer the lookup fails closed with 503.

Each assessment carries a separate `attestation` object (`source: sas_attestation`). A missing,
expired or invalid attestation is never a risk signal. If transaction data is unavailable but at
least one verified attestation exists, the response has `assessmentMode: "partial_attestation_only"`,
no clusters, no scores, and `unknown` risk for wallets without a verified attestation. If neither
source can supply evidence, the endpoint returns the usual 503 `SCORING_UNAVAILABLE`.
