"""SAS attestation verification and partial-data screening."""

from __future__ import annotations

import base64
import json
import struct
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from credlayer.core.config import Settings
from credlayer.main import create_app
from credlayer.sybil import sas
from credlayer.sybil.models import SignalThresholds, WalletSignals
from credlayer.sybil.sas import (
    SAS_PROGRAM_ID,
    SasAttestationProvider,
    TrustPolicy,
    attestation_address,
    b58decode,
    load_policy,
)
from credlayer.sybil.solana import ProviderUnavailable

NOW = datetime(2026, 12, 17, tzinfo=UTC)
WALLET = "11111111111111111111111111111112"
OTHER = "11111111111111111111111111111113"
CRED = "11111111111111111111111111111114"
AUTH = "11111111111111111111111111111115"
SIGNER = "11111111111111111111111111111116"
ROGUE = "11111111111111111111111111111117"
SCHEMA = "11111111111111111111111111111118"
BAD_SCHEMA = "11111111111111111111111111111119"


def key(value: str) -> bytes:
    return b58decode(value)


def blob(raw: bytes) -> bytes:
    return struct.pack("<I", len(raw)) + raw


def credential_acct(authority=AUTH, signers=(SIGNER,)) -> bytes:
    return (
        b"\x00"
        + key(authority)
        + blob(b"issuer")
        + struct.pack("<I", len(signers))
        + b"".join(key(s) for s in signers)
    )


def schema_acct(credential=CRED, fields=(("is_unique", 10), ("score", 3))) -> bytes:
    layout = bytes(t for _, t in fields)
    names = b"".join(blob(n.encode()) for n, _ in fields)
    return (
        b"\x01"
        + key(credential)
        + blob(b"humanity")
        + blob(b"d")
        + blob(layout)
        + blob(names)
        + b"\x00\x01"
    )


def attestation_acct(nonce=WALLET, schema=SCHEMA, signer=SIGNER, expiry=0, unique=True, score=80):
    data = struct.pack("<?Q", unique, score)
    return (
        b"\x02"
        + key(nonce)
        + key(CRED)
        + key(schema)
        + blob(data)
        + key(signer)
        + struct.pack("<q", expiry)
        + b"\x00" * 32
    )


def account(raw: bytes, owner: str = SAS_PROGRAM_ID) -> dict:
    return {"owner": owner, "data": [base64.b64encode(raw).decode(), "base64"]}


def policy(claim="uniqueness", field="is_unique", min_value=None) -> TrustPolicy:
    entry = {"schema": SCHEMA, "claim": claim, "field": field}
    if min_value is not None:
        entry["minValue"] = min_value
    return load_policy(
        json.dumps(
            {
                "issuers": [
                    {"name": "Acme", "credential": CRED, "authority": AUTH, "schemas": [entry]}
                ]
            }
        )
    )


def make_rpc(accounts: dict[str, dict | None], fail: bool = False):
    async def rpc(method, params):
        if fail:
            raise ProviderUnavailable("down")
        assert method == "getMultipleAccounts"
        return {
            "context": {"slot": 123},
            "value": [accounts.get(k) for k in params[0]],
        }

    return rpc


def base_accounts(att: bytes | None, schema=None, credential=None) -> dict:
    accounts = {
        CRED: account(credential or credential_acct()),
        SCHEMA: account(schema or schema_acct()),
    }
    if att is not None:
        accounts[attestation_address(CRED, SCHEMA, WALLET)] = account(att)
    return accounts


async def check(accounts, pol=None, wallet=WALLET, fail=False):
    provider = SasAttestationProvider(pol or policy(), make_rpc(accounts, fail), now=lambda: NOW)
    return (await provider.fetch_many([wallet]))[wallet]


def test_pda_is_off_curve_and_deterministic():
    a = attestation_address(CRED, SCHEMA, WALLET)
    assert a == attestation_address(CRED, SCHEMA, WALLET)
    assert a != attestation_address(CRED, SCHEMA, OTHER)
    assert not sas._on_curve(b58decode(a))


@pytest.mark.asyncio
async def test_valid_attestation_is_verified_with_provenance():
    signals = await check(base_accounts(attestation_acct()))
    (ev,) = signals.evidence
    assert signals.status == "checked" and ev.status == "verified" and ev.claim_met is True
    assert ev.signer == SIGNER and ev.authority == AUTH and ev.slot == 123
    assert ev.observed_at == NOW and ev.attestation_address


@pytest.mark.asyncio
async def test_expired_attestation_is_not_trusted():
    expiry = int(NOW.timestamp()) - 10
    signals = await check(base_accounts(attestation_acct(expiry=expiry)))
    assert signals.evidence[0].status == "expired"
    assert signals.verified == []


@pytest.mark.asyncio
async def test_future_expiry_is_valid():
    expiry = int(NOW.timestamp()) + 3600
    signals = await check(base_accounts(attestation_acct(expiry=expiry)))
    assert signals.evidence[0].status == "verified"
    assert signals.evidence[0].expires_at is not None


@pytest.mark.asyncio
async def test_missing_attestation_is_not_evidence():
    signals = await check(base_accounts(None))
    assert signals.status == "checked" and signals.evidence == []


@pytest.mark.asyncio
async def test_unauthorized_signer_is_untrusted():
    signals = await check(base_accounts(attestation_acct(signer=ROGUE)))
    assert signals.evidence[0].status == "untrusted"


@pytest.mark.asyncio
async def test_wrong_credential_authority_is_untrusted():
    signals = await check(base_accounts(attestation_acct(), credential=credential_acct(ROGUE)))
    assert signals.evidence[0].status == "untrusted"


@pytest.mark.asyncio
async def test_schema_from_other_credential_is_untrusted():
    signals = await check(base_accounts(attestation_acct(), schema=schema_acct(credential=ROGUE)))
    assert signals.evidence[0].status == "untrusted"


@pytest.mark.asyncio
async def test_wrong_owner_is_invalid():
    accounts = base_accounts(None)
    accounts[attestation_address(CRED, SCHEMA, WALLET)] = account(attestation_acct(), owner=ROGUE)
    signals = await check(accounts)
    assert signals.evidence[0].status == "invalid"
    assert signals.verified == []


@pytest.mark.asyncio
async def test_data_not_matching_schema_is_invalid():
    bad = attestation_acct()[: -32 - 8 - 32 - 4 - 9] + b""  # truncated garbage
    accounts = base_accounts(None)
    accounts[attestation_address(CRED, SCHEMA, WALLET)] = account(bad)
    signals = await check(accounts)
    assert signals.evidence[0].status == "invalid"


@pytest.mark.asyncio
async def test_nonce_for_other_wallet_is_invalid():
    signals = await check(base_accounts(attestation_acct(nonce=OTHER)))
    assert signals.evidence[0].status == "invalid"


@pytest.mark.asyncio
async def test_reputation_threshold():
    pol = policy("reputation", "score", min_value=90)
    signals = await check(base_accounts(attestation_acct(score=80)), pol)
    assert signals.evidence[0].status == "verified"
    assert signals.evidence[0].claim_met is False


@pytest.mark.asyncio
async def test_rpc_failure_is_unavailable_not_empty():
    signals = await check({}, fail=True)
    assert signals.status == "unavailable" and signals.evidence == []


@pytest.mark.asyncio
async def test_no_policy_is_not_configured():
    provider = SasAttestationProvider(None, make_rpc({}), now=lambda: NOW)
    signals = (await provider.fetch_many([WALLET]))[WALLET]
    assert signals.status == "not_configured"


def test_malformed_policy_rejected():
    with pytest.raises(ValueError):
        load_policy("{not json")


# ------------------------------------------------------------ endpoint behaviour


def tx_signals(address):
    return WalletSignals(
        address=address,
        transactions=[],
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )


def run_screen(monkeypatch, *, tx_fails, accounts, rpc_fails=False, with_policy=True):
    from credlayer.api import auth
    from credlayer.api.v1 import scores

    class FakeProvider:
        def __init__(self, settings, cache=None):
            pass

        async def fetch(self, address):
            if tx_fails:
                raise ProviderUnavailable("down", reason="timeout")
            return tx_signals(address)

        async def rpc(self, method, params):
            return await make_rpc(accounts, rpc_fails)(method, params)

    configured = Settings(
        database_url="postgresql+asyncpg://example",
        solana_rpc_url="https://rpc.example",
        screening_api_key="test-only-key",
        signal_cache_ttl_seconds=0,
        sas_trust_policy=(
            json.dumps(
                {
                    "issuers": [
                        {
                            "name": "Acme",
                            "credential": CRED,
                            "authority": AUTH,
                            "schemas": [
                                {"schema": SCHEMA, "claim": "uniqueness", "field": "is_unique"}
                            ],
                        }
                    ]
                }
            )
            if with_policy
            else None
        ),
    )
    monkeypatch.setattr(scores, "get_settings", lambda: configured)
    monkeypatch.setattr(auth, "get_settings", lambda: configured)
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", FakeProvider)
    with TestClient(create_app()) as client:
        return client.post(
            "/api/v1/screen", json={"wallets": [WALLET]}, headers={"X-API-Key": "test-only-key"}
        )


def test_rpc_outage_with_valid_attestation_returns_labelled_partial(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=True, accounts=base_accounts(attestation_acct()))
    assert r.status_code == 200
    a = r.json()["data"]["assessments"][0]
    assert a["assessmentStatus"] == "partial" and a["missingSources"] == ["transactions"]
    assert a["riskScore"] is None and a["riskLevel"] == "undetermined"
    assert a["attestationFactors"][0]["effect"] == "mitigating"
    assert a["attestationEvidence"][0]["status"] == "verified"
    assert r.json()["data"]["summary"]["partialAssessments"] == 1


def test_rpc_outage_without_attestation_is_503(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=True, accounts=base_accounts(None))
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SCORING_UNAVAILABLE"


def test_rpc_outage_with_expired_attestation_is_503(monkeypatch):
    expired = attestation_acct(expiry=1)
    r = run_screen(monkeypatch, tx_fails=True, accounts=base_accounts(expired))
    assert r.status_code == 503


def test_attestations_unavailable_rpc_works_continues_labelled_partial(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=False, accounts={}, rpc_fails=True)
    assert r.status_code == 200
    a = r.json()["data"]["assessments"][0]
    assert a["riskScore"] is not None
    assert a["assessmentStatus"] == "partial" and a["missingSources"] == ["attestations"]


def test_missing_attestation_does_not_raise_risk(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=False, accounts=base_accounts(None))
    a = r.json()["data"]["assessments"][0]
    assert a["assessmentStatus"] == "complete"
    assert a["attestationAdjustment"] == 0 and a["attestationFactors"] == []
    assert a["riskScore"] == a["transactionRiskScore"]


def test_valid_attestation_adjusts_separately_from_transaction_score(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=False, accounts=base_accounts(attestation_acct()))
    a = r.json()["data"]["assessments"][0]
    assert a["attestationAdjustment"] == -15
    assert a["riskScore"] == max(0, a["transactionRiskScore"] - 15)
    assert all(f["source"] == "transactions" for f in a["factors"])


def test_no_policy_behaves_as_before(monkeypatch):
    r = run_screen(monkeypatch, tx_fails=False, accounts={}, with_policy=False)
    a = r.json()["data"]["assessments"][0]
    assert a["assessmentStatus"] == "complete" and a["attestationStatus"] == "not_configured"


def test_attestation_weights_validated():
    t = SignalThresholds(attestation_weights={"bogus": 5})
    with pytest.raises(ValueError):
        t.validate_weights()
