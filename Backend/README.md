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

3. **Run the setup SQL:**
   - Open Supabase SQL Editor
   - Copy entire `Backend/supabase_setup.sql` file
   - Paste and run in SQL Editor
   - This creates all 10 tables with correct schema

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
- The `supabase_setup.sql` includes all tables from migrations 001-007
- After initial setup, migrations run automatically on Railway deploys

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

## 2. Microservice Integration (`models/` Service)

The Backend acts as an API gateway for the standalone ML service (`models/`).

Configure `ML_SERVICE_URL` to the deployed ML service URL in production. For local development only, set it to `http://127.0.0.1:8001`.
```env
ML_SERVICE_URL=https://<deployed-ml-service-host>
```

*Make sure the `models/` service is running in a separate terminal:*
```bash
cd ../models
uv run uvicorn credlayer_ml.main:app --port 8001 --reload
```

---

Startup logs missing required configuration names without values. `/readyz` reports database, Solana source, screening auth, and Redis status; Redis may be `disabled`. Scoring returns HTTP 503 with stable code `SCORING_UNAVAILABLE` when configuration or the RPC source is unavailable.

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

### Single Wallet Reputation Score (GET)
Queries the GNN model through the gateway:
```bash
curl -s http://localhost:8000/api/v1/scores/FfetZ9oHhYmHQq7n7K37UQAMCu3pf4Bx5TKyKQpTSQYs | python3 -m json.tool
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

For a fresh Supabase project, open the SQL Editor and run:

```text
Backend/scripts/supabase_launchpad_integration.sql
```

The script is additive and does not drop the public schema or existing data. It creates
the existing CredLayer tables and the launchpad campaign tables. It also enables RLS
on backend-managed tables; the FastAPI service should use the Supabase direct
PostgreSQL connection (not browser-side Supabase access) and an API key for protected
business routes.

For an existing database already managed by Alembic, prefer migration `008_launchpad_campaigns`
instead of the complete SQL script:

```bash
cd Backend
uv run alembic upgrade head
```

The Developer Dashboard and API Keys pages require only:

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
3. **Deploy** - migrations run automatically via Dockerfile

### Important: Use Direct Connection

Railway deployments MUST use Supabase **Direct Connection** (port 5432):
- ✅ `db.xxx.supabase.co:5432` - Direct connection
- ❌ `aws-x-xx.pooler.supabase.com:6543` - Transaction pooler (don't use)

The transaction pooler is only for serverless functions, not containers.

### Deployment Troubleshooting

See detailed guides:
- `RAILWAY_SETUP.md` - Complete Railway deployment guide
- `SUPABASE_RESET_GUIDE.md` - Fix schema issues
- `QUICK_FIX.md` - Common error solutions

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
├── supabase_setup.sql   # Complete database setup
└── README.md            # This file
```

---

## 9. Database Schema

All tables from migrations 001-007:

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
| `alembic_version` | Migration tracking |

---

## 10. Environment Variables

### Required
```env
DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/db
ENVIRONMENT=development|production
# Shared secret for POST /api/v1/screen (X-API-Key header). Set a strong random value.
SCREENING_API_KEY=
# Plus one of: SOLANA_RPC_URL or HELIUS_API_KEY
```

### Optional
```env
# Redis (optional - app works without it)
REDIS_URL=redis://localhost:6379/0

# ML Service
# Local development only; production must use the deployed ML service URL.
ML_SERVICE_URL=https://<deployed-ml-service-host>

# API Configuration
API_V1_PREFIX=/api/v1
LOG_LEVEL=INFO
CORS_ORIGINS=["http://localhost:3000"]

# Supabase (for future auth integration)
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx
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

- **Deployment:** `RAILWAY_SETUP.md`
- **Database Issues:** `SUPABASE_RESET_GUIDE.md`
- **Quick Fixes:** `QUICK_FIX.md`
- **Scripts:** `scripts/README.md`
- **API Spec:** `docs/backend-ai-specification.md`
- **Supabase Setup:** Run `supabase_setup.sql` in SQL Editor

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

Send the key as `Authorization: Bearer <key>` or `X-API-Key: <key>`. The screening run
does not fabricate results: if real Solana transaction coverage is unavailable, it records
`unknown` and requires human review. The optional ML score endpoint remains isolated and is
not a verified fraud finding.

Apply the campaign migration with:

```bash
uv run alembic upgrade head
```

## 14. Common Issues

### "Column does not exist" errors
Schema mismatch. See `SUPABASE_RESET_GUIDE.md` or run `scripts/check_migrations.py`.

### "Network is unreachable" on Railway
Check DATABASE_URL uses direct connection (port 5432, not 6543).

### Redis connection errors
Redis is optional. Set `REDIS_URL` or leave empty - app will work without it.

### Prepared statement errors
Use direct connection, not transaction pooler. Or add `?prepared_statement_cache_size=0` to DATABASE_URL.

---

**Need Help?** Check the documentation files in `Backend/` or run diagnostic scripts in `Backend/scripts/`.


## Authentication

`POST /api/v1/screen` requires the `SCREENING_API_KEY` secret (set it as a Railway
service variable; never commit it). Send it as `X-API-Key: <key>` (or
`Authorization: Bearer <key>`). A missing or wrong key returns `401`; an unset
server variable returns `503`. `/healthz` and `/readyz` stay public.

Campaign endpoints use per-owner keys from `POST /api/v1/api-keys` over the same header.

Swagger: open `/docs`, click **Authorize**, paste the key once into `ApiKeyAuth`, then
use **Try it out**. cURL:

```bash
curl -X POST "$API_URL/api/v1/screen" -H "X-API-Key: $KEY" \
  -H "Content-Type: application/json" -d '{"wallets": ["<solana address>"]}'
```

## Solana Attestation Service (SAS) evidence

Optional. Set `SAS_TRUST_POLICY` (JSON) to enable; optionally `SAS_RPC_URL` to read attestations from a separate RPC.

```json
{"issuers":[{"name":"Acme","credential":"<credential PDA>","authority":"<pinned credential authority>",
 "allowedSigners":["<optional signer subset>"],
 "schemas":[{"schema":"<schema PDA>","claim":"uniqueness|reputation|eligibility","field":"<field name>","minValue":50}]}]}
```

Attestations are looked up at the PDA `["attestation", credential, schema, wallet]` (wallet as nonce). An attestation counts only if it is SAS-owned, bound to the wallet/credential/schema, signed by a current authorized signer of a credential whose authority matches the policy, unexpired, and decodes against its schema. Missing attestations add no risk. Verified claims appear in `attestationFactors`/`attestationEvidence`, separate from transaction `factors`; `assessmentStatus: partial` and `missingSources` label incomplete evidence.
