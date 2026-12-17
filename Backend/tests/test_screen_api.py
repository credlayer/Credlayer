from datetime import UTC, datetime

from fastapi.testclient import TestClient

from credlayer.api.auth import require_screening_api_key
from credlayer.core.config import Settings
from credlayer.main import create_app
from credlayer.sybil.models import WalletSignals

ADDRESS = "1" * 32


class FakeProvider:
    def __init__(self, settings, cache=None):
        pass

    async def fetch(self, address):
        return WalletSignals(
            address=address,
            transactions=[],
            fetched_at=datetime.now(UTC),
            requested_history=10,
            history_complete=True,
        )


def test_screen_returns_assessments_and_summary(monkeypatch):
    from credlayer.api import auth
    from credlayer.api.v1 import scores

    configured = Settings(
        database_url="postgresql+asyncpg://example",
        solana_rpc_url="https://rpc.example",
        screening_api_key="test-only-key",
    )
    monkeypatch.setattr(scores, "get_settings", lambda: configured)
    monkeypatch.setattr(auth, "get_settings", lambda: configured)
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", FakeProvider)
    app = create_app()
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/screen",
            json={"wallets": [ADDRESS]},
            headers={"X-API-Key": "test-only-key"},
        )

    assert response.status_code == 200
    body = response.json()["data"]
    assert body["summary"]["walletsScreened"] == 1
    assert body["assessments"][0]["address"] == ADDRESS
    assert "riskLevel" in body["assessments"][0]


def test_screen_rejects_invalid_address_with_400():
    app = create_app()
    app.dependency_overrides[require_screening_api_key] = lambda: object()
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": ["not-a-solana-address"]})
    assert response.status_code == 400


def test_screen_requires_api_key():
    from credlayer.api import auth

    original = auth.get_settings
    auth.get_settings = lambda: Settings(database_url=None)
    try:
        with TestClient(create_app()) as client:
            response = client.post("/api/v1/screen", json={"wallets": [ADDRESS]})
        assert response.status_code == 401
    finally:
        auth.get_settings = original


def test_screen_returns_stable_503_when_unconfigured(monkeypatch):
    from credlayer.api.v1 import scores

    monkeypatch.setattr(
        scores, "get_settings", lambda: Settings(database_url="postgresql+asyncpg://example")
    )
    app = create_app()
    app.dependency_overrides[require_screening_api_key] = lambda: object()
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": [ADDRESS]})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SCORING_UNAVAILABLE"
