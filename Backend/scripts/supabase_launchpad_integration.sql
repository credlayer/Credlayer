-- CredLayer Supabase integration schema
-- Safe to run in Supabase SQL Editor on an existing or empty database.
-- This is additive: it does not drop or reset existing tables.
--
-- Run this instead of starting from migrations on a fresh Supabase database.
-- Existing databases should normally run Alembic 008 instead.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(64) NOT NULL,
    credential_type VARCHAR(64) NOT NULL,
    credential_value TEXT NOT NULL,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    verified_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_credentials_wallet_address ON credentials(wallet_address);
CREATE INDEX IF NOT EXISTS ix_credentials_verification_status ON credentials(verification_status);

CREATE TABLE IF NOT EXISTS connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_wallet VARCHAR(64) NOT NULL,
    to_wallet VARCHAR(64) NOT NULL,
    connection_type VARCHAR(32) NOT NULL,
    trust_weight DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_connections_from_wallet ON connections(from_wallet);
CREATE INDEX IF NOT EXISTS ix_connections_to_wallet ON connections(to_wallet);
CREATE UNIQUE INDEX IF NOT EXISTS ix_connection_pair ON connections(from_wallet, to_wallet);

CREATE TABLE IF NOT EXISTS agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id VARCHAR(128) NOT NULL UNIQUE,
    owner_wallet VARCHAR(64) NOT NULL,
    name VARCHAR(256) NOT NULL,
    description TEXT,
    permissions JSONB NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'active',
    metadata JSONB,
    agent_metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_agents_agent_id ON agents(agent_id);
CREATE INDEX IF NOT EXISTS ix_agents_owner_wallet ON agents(owner_wallet);
ALTER TABLE agents ADD COLUMN IF NOT EXISTS agent_metadata JSONB;

CREATE TABLE IF NOT EXISTS agent_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id VARCHAR(128) NOT NULL,
    activity_type VARCHAR(64) NOT NULL,
    endpoint VARCHAR(256) NOT NULL,
    method VARCHAR(16) NOT NULL,
    status_code INTEGER NOT NULL,
    request_data JSONB,
    response_data JSONB,
    error_message TEXT,
    duration_ms INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_agent_activity_agent_id ON agent_activity(agent_id);
CREATE INDEX IF NOT EXISTS ix_agent_activity_created_at ON agent_activity(created_at);

CREATE TABLE IF NOT EXISTS activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    event_category VARCHAR(32) NOT NULL,
    title VARCHAR(256) NOT NULL,
    description TEXT,
    status VARCHAR(32) NOT NULL,
    metadata JSONB,
    error_details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_activity_wallet_address ON activity(wallet_address);
CREATE INDEX IF NOT EXISTS ix_activity_event_type ON activity(event_type);
CREATE INDEX IF NOT EXISTS ix_activity_created_at ON activity(created_at);

CREATE TABLE IF NOT EXISTS settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(64) NOT NULL UNIQUE,
    preferences JSONB NOT NULL,
    notifications JSONB NOT NULL,
    privacy JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_settings_wallet_address ON settings(wallet_address);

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
CREATE INDEX IF NOT EXISTS ix_api_keys_key_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS ix_api_keys_owner_wallet ON api_keys(owner_wallet);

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
CREATE INDEX IF NOT EXISTS ix_webhooks_owner_wallet ON webhooks(owner_wallet);
ALTER TABLE webhooks ADD COLUMN IF NOT EXISTS webhook_metadata JSONB;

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
CREATE INDEX IF NOT EXISTS ix_request_logs_api_key_id ON request_logs(api_key_id);
CREATE INDEX IF NOT EXISTS ix_request_logs_owner_wallet ON request_logs(owner_wallet);
CREATE INDEX IF NOT EXISTS ix_request_logs_created_at ON request_logs(created_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key VARCHAR(255) NOT NULL,
    endpoint VARCHAR(255) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    status_code VARCHAR(32) NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_idempotency_keys_idempotency_key
    ON idempotency_keys(idempotency_key);
CREATE INDEX IF NOT EXISTS ix_idempotency_keys_request_hash ON idempotency_keys(request_hash);

CREATE TABLE IF NOT EXISTS campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_wallet VARCHAR(64) NOT NULL,
    name VARCHAR(256) NOT NULL,
    description TEXT,
    campaign_started_at TIMESTAMPTZ,
    screening_status VARCHAR(32) NOT NULL DEFAULT 'not_started',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_campaigns_owner_wallet ON campaigns(owner_wallet);
CREATE INDEX IF NOT EXISTS ix_campaigns_owner_created ON campaigns(owner_wallet, created_at DESC);

CREATE TABLE IF NOT EXISTS campaign_wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    address VARCHAR(44) NOT NULL,
    screening_status VARCHAR(32) NOT NULL DEFAULT 'not_assessed',
    assessment JSONB NOT NULL DEFAULT '{}'::jsonb,
    review_decision JSONB,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_campaign_wallet_address UNIQUE (campaign_id, address)
);
CREATE INDEX IF NOT EXISTS ix_campaign_wallets_campaign_id
    ON campaign_wallets(campaign_id);
CREATE INDEX IF NOT EXISTS ix_campaign_wallets_campaign_status
    ON campaign_wallets(campaign_id, screening_status);
CREATE INDEX IF NOT EXISTS ix_campaign_wallets_address
    ON campaign_wallets(address);
ALTER TABLE campaign_wallets
    ADD COLUMN IF NOT EXISTS review_decision JSONB;
ALTER TABLE campaign_wallets
    ADD COLUMN IF NOT EXISTS screened_at TIMESTAMPTZ;
ALTER TABLE campaigns
    ADD COLUMN IF NOT EXISTS campaign_started_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS auth_nonces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(44) NOT NULL,
    nonce VARCHAR(64) NOT NULL UNIQUE,
    origin VARCHAR(512) NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_auth_nonces_wallet_issued
    ON auth_nonces(wallet_address, issued_at);
CREATE INDEX IF NOT EXISTS ix_auth_nonces_expires_at ON auth_nonces(expires_at);

CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_address VARCHAR(44) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    origin VARCHAR(512) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_wallet ON auth_sessions(wallet_address);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_expires_at ON auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS screening_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    status VARCHAR(32) NOT NULL,
    result JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_screening_runs_campaign_created
    ON screening_runs(campaign_id, created_at);

CREATE TABLE IF NOT EXISTS wallet_screening_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_wallet VARCHAR(44) NOT NULL,
    request JSONB NOT NULL,
    result JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_wallet_screening_runs_owner_wallet
    ON wallet_screening_runs(owner_wallet);
CREATE INDEX IF NOT EXISTS ix_wallet_screening_runs_owner_created
    ON wallet_screening_runs(owner_wallet, created_at, id);

CREATE TABLE IF NOT EXISTS campaign_wallet_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_wallet_id UUID NOT NULL REFERENCES campaign_wallets(id) ON DELETE CASCADE,
    decision VARCHAR(32) NOT NULL,
    reviewer_wallet VARCHAR(44) NOT NULL,
    rationale TEXT NOT NULL,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_campaign_wallet_reviews_wallet_reviewed
    ON campaign_wallet_reviews(campaign_wallet_id, reviewed_at);

-- The backend authenticates API keys in FastAPI. Prevent direct browser/anon
-- access to these tables through Supabase's PostgREST API unless policies are
-- deliberately added for a future Supabase-identity implementation.
ALTER TABLE credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE screening_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_screening_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_wallet_reviews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    RAISE NOTICE 'CredLayer Supabase launchpad schema is ready.';
END $$;
