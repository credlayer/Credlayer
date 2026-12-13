-- CredLayer Developer Page tables
-- Run in Supabase SQL Editor.
-- Additive only; it does not reset or drop existing tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- API key records.
-- Only the SHA-256 key hash is stored. The full key is returned once at creation.
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key_hash VARCHAR(128) NOT NULL UNIQUE,
    key_prefix VARCHAR(16) NOT NULL,
    owner_wallet VARCHAR(64) NOT NULL,
    name VARCHAR(256) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    permissions JSONB,
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_api_keys_key_hash
    ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS ix_api_keys_owner_wallet
    ON api_keys(owner_wallet);

-- Developer dashboard request usage and request details.
CREATE TABLE IF NOT EXISTS request_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    api_key_id UUID,
    owner_wallet VARCHAR(64) NOT NULL,
    method VARCHAR(16) NOT NULL,
    endpoint VARCHAR(512) NOT NULL,
    status_code INTEGER NOT NULL,
    request_headers JSONB,
    request_body JSONB,
    response_body JSONB,
    error_message TEXT,
    duration_ms INTEGER,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_request_logs_api_key_id
    ON request_logs(api_key_id);
CREATE INDEX IF NOT EXISTS ix_request_logs_owner_wallet
    ON request_logs(owner_wallet);
CREATE INDEX IF NOT EXISTS ix_request_logs_created_at
    ON request_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS ix_request_logs_owner_created
    ON request_logs(owner_wallet, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_request_logs_owner_status
    ON request_logs(owner_wallet, status_code);

-- Optional developer webhook subscriptions.
CREATE TABLE IF NOT EXISTS webhooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_wallet VARCHAR(64) NOT NULL,
    url VARCHAR(512) NOT NULL,
    event_types TEXT[] NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    secret VARCHAR(128),
    metadata JSONB,
    webhook_metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_webhooks_owner_wallet
    ON webhooks(owner_wallet);
CREATE INDEX IF NOT EXISTS ix_webhooks_owner_active
    ON webhooks(owner_wallet, is_active);

-- Backend-managed tables: deny anonymous/browser access while using FastAPI
-- with the Supabase PostgreSQL connection for server-side operations.
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhooks ENABLE ROW LEVEL SECURITY;

-- Useful verification query:
-- SELECT table_name
-- FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('api_keys', 'request_logs', 'webhooks')
-- ORDER BY table_name;
