from datetime import UTC, datetime
from types import SimpleNamespace

import httpx  # pyright: ignore[reportMissingImports]
import pytest  # type: ignore
from fastapi.testclient import TestClient  # type: ignore

from credlayer.api.deps import get_db_session
from credlayer.core.config import Settings
from credlayer.main import create_app
from credlayer.sybil.attestations import (
    AttestationUnavailable,
    RelayerAttestationClient,
    fetch_attestations,
)
from credlayer.sybil.models import WalletSignals
from credlayer.sybil.solana import ProviderUnavailable

W1 = "1" * 32
W2 = "11111111111111111111111111111112"
W3 = "11111111111111111111111111111113"
W4 = "11111111111111111111111111111114"
ISSUER = "Issuer1111111111111111111111111111111111111"


def relayer_body(status, risk="LOW", score=800, expiry=0):
    data = {"verified": status == "verified", "status": status, "attestationPda": "pda"}
    data["attestation"] = (
        {"trustScore": score, "riskLevel": risk, "expiry": expiry, "issuer": ISSUER}
        if status == "verified"
        else None
    )
    return {"success": True, "data": data}


def make_settings(**kw):
    base = dict(
        database_url="postgresql+asyncpg://x",
        solana_rpc_url="https://rpc.example",
        relayer_url="https://relayer.example",
        relayer_api_key="rk",
    )
    base.update(kw)
    return Settings(**base)


class OkProvider:
    def __init__(self, settings, cache=None):
        pass

    async def fetch(self, address):
        return WalletSignals(
            address=address,
            fetched_at=datetime.now(UTC),
            requested_history=10,
            history_complete=True,
        )


class DownProvider(OkProvider):
    async def fetch(self, address):
        raise ProviderUnavailable("down", reason="rpc_error")


class FakeDatabase:
    def add(self, _value):
        return None

    async def commit(self):
        return None


def run(monkeypatch, settings, provider, relayer, wallets):
    """relayer: dict wallet -> relayer JSON body | int status | Exception"""
    from credlayer.api.auth import require_api_key
    from credlayer.api.v1 import scores

    monkeypatch.setattr(scores, "get_settings", lambda: settings)
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", provider)

    def handler(request: httpx.Request):
        assert request.headers["x-relayer-api-key"] == "rk"
        assert request.method == "GET"  # screening never issues attestations
        wallet = request.url.path.rsplit("/", 1)[1]
        value = relayer[wallet]
        if isinstance(value, Exception):
            raise value
        if isinstance(value, int):
            return httpx.Response(value, json={"success": False})
        return httpx.Response(200, json=value)

    transport = httpx.MockTransport(handler)
    real = httpx.AsyncClient
    monkeypatch.setattr(
        "credlayer.sybil.attestations.httpx.AsyncClient",
        lambda **kw: real(transport=transport, **kw),
    )
    app = create_app()
    app.dependency_overrides[require_api_key] = lambda: SimpleNamespace(owner_wallet=W1)

    async def get_test_db():
        yield FakeDatabase()

    app.dependency_overrides[get_db_session] = get_test_db
    with TestClient(app) as client:
        return client.post("/api/v1/screen", json={"wallets": wallets}, headers={"X-API-Key": "k"})


def test_valid_attestation_alongside_transaction_analysis(monkeypatch):
    r = run(monkeypatch, make_settings(), OkProvider, {W1: relayer_body("verified")}, [W1])
    body = r.json()["data"]
    assert r.status_code == 200
    assert body["assessmentMode"] == "complete"
    assert body["sources"] == {"transactions": "ok", "attestations": "ok"}
    a = body["assessments"][0]
    assert a["assessmentType"] == "transaction_analysis"
    assert a["attestation"]["verified"] is True
    assert a["attestation"]["trustScore"] == 800
    assert a["attestation"]["riskLevel"] == "LOW"
    assert a["attestation"]["source"] == "sas_attestation"
    # attestation is separate evidence, not a transaction factor
    assert all(f["name"] != "sas_attestation" for f in a["factors"])


def test_missing_attestation_is_not_a_risk_signal(monkeypatch):
    r = run(monkeypatch, make_settings(), OkProvider, {W1: relayer_body("not_found")}, [W1])
    a = r.json()["data"]["assessments"][0]
    assert a["attestation"]["status"] == "not_found"
    assert a["attestation"]["verified"] is False
    assert a["riskLevel"] == "unknown"


@pytest.mark.parametrize("status", ["expired", "invalid_issuer", "invalid_schema"])
def test_rejected_attestations_carry_no_trust_data(monkeypatch, status):
    r = run(monkeypatch, make_settings(), OkProvider, {W1: relayer_body(status)}, [W1])
    att = r.json()["data"]["assessments"][0]["attestation"]
    assert att["status"] == status
    assert att["verified"] is False
    assert att["trustScore"] is None and att["riskLevel"] is None


def test_partial_assessment_when_rpc_down_but_attestations_available(monkeypatch):
    relayer = {
        W1: relayer_body("verified", risk="HIGH", score=100),
        W2: relayer_body("verified", risk="MINIMAL", score=950),
        W3: relayer_body("not_found"),
        W4: relayer_body("expired"),
    }
    r = run(monkeypatch, make_settings(), DownProvider, relayer, [W1, W2, W3, W4])
    body = r.json()["data"]
    assert r.status_code == 200
    assert body["assessmentMode"] == "partial_attestation_only"
    assert body["sources"] == {"transactions": "unavailable", "attestations": "ok"}
    assert body["clusters"] == []
    by = {a["address"]: a for a in body["assessments"]}
    assert [by[w]["riskLevel"] for w in (W1, W2, W3, W4)] == ["high", "low", "unknown", "unknown"]
    for a in by.values():
        assert a["assessmentType"] == "attestation_only"
        assert a["riskScore"] is None and a["dataCoverage"] == 0 and a["confidence"] == 0
        assert a["factors"] == []
        assert "Partial assessment" in a["limitations"][0]
    assert body["summary"]["unknownRisk"] == 2


def test_rpc_down_and_no_verified_attestation_is_503(monkeypatch):
    r = run(monkeypatch, make_settings(), DownProvider, {W1: relayer_body("not_found")}, [W1])
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SCORING_UNAVAILABLE"


def test_both_sources_unavailable_is_503(monkeypatch):
    r = run(monkeypatch, make_settings(), DownProvider, {W1: 503}, [W1])
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SCORING_UNAVAILABLE"


def test_relayer_down_keeps_transaction_analysis(monkeypatch):
    r = run(monkeypatch, make_settings(), OkProvider, {W1: httpx.ConnectError("x")}, [W1])
    body = r.json()["data"]
    assert r.status_code == 200
    assert body["sources"]["attestations"] == "unavailable"
    a = body["assessments"][0]
    assert a["attestation"]["status"] == "unavailable"
    assert any("attestation" in x.lower() for x in a["limitations"])


def test_mixed_cohort_states_and_partial_relayer(monkeypatch):
    relayer = {W1: relayer_body("verified"), W2: relayer_body("not_found"), W3: 503}
    r = run(monkeypatch, make_settings(), OkProvider, relayer, [W1, W2, W3])
    body = r.json()["data"]
    assert body["sources"]["attestations"] == "partial"
    assert [a["attestation"]["status"] for a in body["assessments"]] == [
        "verified",
        "not_found",
        "unavailable",
    ]


def test_attestation_only_config_without_rpc(monkeypatch):
    s = make_settings(solana_rpc_url=None)
    r = run(monkeypatch, s, OkProvider, {W1: relayer_body("verified")}, [W1])
    body = r.json()["data"]
    assert body["assessmentMode"] == "partial_attestation_only"
    assert body["sources"]["transactions"] == "not_configured"


@pytest.mark.asyncio
async def test_client_rejects_unknown_status_and_non_200(monkeypatch):
    s = make_settings()
    real = httpx.AsyncClient
    responses = iter(
        [httpx.Response(200, json={"data": {"status": "weird"}}), httpx.Response(401, json={})]
    )
    transport = httpx.MockTransport(lambda req: next(responses))
    monkeypatch.setattr(
        "credlayer.sybil.attestations.httpx.AsyncClient",
        lambda **kw: real(transport=transport, **kw),
    )
    client = RelayerAttestationClient(s)
    with pytest.raises(AttestationUnavailable):
        await client.fetch(W1)
    with pytest.raises(AttestationUnavailable):
        await client.fetch(W1)
    await client.close()
    assert (await fetch_attestations(RelayerAttestationClient(s), [])) == {}
