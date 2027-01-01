from datetime import UTC, datetime
from types import SimpleNamespace

from fastapi.testclient import TestClient

from credlayer.api.auth import require_api_key
from credlayer.api.deps import get_db_session
from credlayer.core.config import Settings
from credlayer.main import create_app
from credlayer.sybil.models import Transfer, WalletSignals, WalletTransaction

ADDRESS = "1" * 32
OTHER_ADDRESS = "11111111111111111111111111111112"


class FakeProvider:
    def __init__(self, settings, cache=None):
        pass

    async def fetch(self, address):
        return WalletSignals(
            address=address,
            transactions=[],
            funding_status="unresolved",
            funding_reason="history_cap",
            fetched_at=datetime.now(UTC),
            requested_history=10,
            history_complete=True,
        )


class PartiallyFailingProvider:
    def __init__(self, settings, cache=None):
        pass

    async def fetch(self, address):
        if address == ADDRESS:
            from credlayer.sybil.solana import ProviderUnavailable

            raise ProviderUnavailable("test RPC failure", reason="rpc_error")
        return WalletSignals(
            address=address,
            transactions=[],
            funding_status="unresolved",
            funding_reason="not_found",
            fetched_at=datetime.now(UTC),
            requested_history=10,
            history_complete=True,
        )


class FakeDatabase:
    def __init__(self):
        self.added = []

    def add(self, value):
        self.added.append(value)

    async def commit(self):
        return None


def _screen_app():
    app = create_app()
    app.dependency_overrides[require_api_key] = lambda: SimpleNamespace(owner_wallet=ADDRESS)
    database = FakeDatabase()

    async def get_test_db():
        yield database

    app.dependency_overrides[get_db_session] = get_test_db
    return app, database


def test_screen_returns_assessments_and_summary(monkeypatch):
    from credlayer.api.v1 import scores

    configured = Settings(
        database_url="postgresql+asyncpg://example",
        solana_rpc_url="https://rpc.example",
    )
    monkeypatch.setattr(scores, "get_settings", lambda: configured)
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", FakeProvider)
    app, database = _screen_app()
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/screen",
            json={"wallets": [ADDRESS]},
        )

    assert response.status_code == 200
    body = response.json()["data"]
    assert body["summary"]["walletsScreened"] == 1
    assert body["summary"]["unresolvedWallets"] == 1
    assert body["assessments"][0]["address"] == ADDRESS
    assert "riskLevel" in body["assessments"][0]
    assert body["assessments"][0]["riskLevel"] == "unknown"
    assert body["assessments"][0]["fundingStatus"] == "unresolved"
    assert body["assessments"][0]["fundingReason"] == "history_cap"
    assert body["assessments"][0]["fundingPath"] == []
    assert body["assessments"][0]["dataCoverage"] == 0
    assert body["assessments"][0]["riskScore"] is None
    assert body["runId"]
    assert len(database.added) == 1
    assert database.added[0].owner_wallet == ADDRESS


def test_screen_exposes_known_service_funding_status_and_source_path(monkeypatch):
    from credlayer.api.v1 import scores

    service = "11111111111111111111111111111112"

    class ServiceFundedProvider:
        def __init__(self, settings, cache=None):
            pass

        async def fetch(self, address):
            return WalletSignals(
                address=address,
                transactions=[
                    WalletTransaction(
                        signature="service-fund",
                        program_ids=["application-program"],
                        transfers=[
                            Transfer(
                                source=service,
                                destination=address,
                                amount=2_000_000,
                                signature="service-fund",
                            )
                        ],
                    )
                ],
                funding_status="funded_by_known_service",
                funding_source=service,
                funding_transfer_signature="service-fund",
                funding_path=[address, service],
                fetched_at=datetime.now(UTC),
                requested_history=10,
                history_complete=True,
            )

    monkeypatch.setattr(
        scores,
        "get_settings",
        lambda: Settings(
            database_url="postgresql+asyncpg://example",
            solana_rpc_url="https://rpc.example",
        ),
    )
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", ServiceFundedProvider)
    app, _ = _screen_app()
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": [ADDRESS]})

    assert response.status_code == 200
    assessment = response.json()["data"]["assessments"][0]
    assert assessment["fundingStatus"] == "funded_by_known_service"
    assert assessment["fundingSource"] == service
    assert assessment["fundingPath"] == [ADDRESS, service]


def test_screen_keeps_other_wallets_when_one_rpc_fetch_fails(monkeypatch):
    from credlayer.api.v1 import scores

    monkeypatch.setattr(
        scores,
        "get_settings",
        lambda: Settings(
            database_url="postgresql+asyncpg://example",
            solana_rpc_url="https://rpc.example",
        ),
    )
    monkeypatch.setattr(scores, "SolanaWalletSignalProvider", PartiallyFailingProvider)
    app, _ = _screen_app()
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/screen",
            json={"wallets": [ADDRESS, OTHER_ADDRESS]},
        )

    assert response.status_code == 200
    body = response.json()["data"]
    assert body["assessmentMode"] == "partial"
    assert body["sources"]["transactions"] == "partial"
    failed, empty = body["assessments"]
    assert failed["address"] == ADDRESS
    assert failed["riskLevel"] == "unknown"
    assert failed["fundingReason"] == "rpc_error"
    assert failed["dataCoverage"] == 0
    assert empty["address"] == OTHER_ADDRESS
    assert empty["riskLevel"] == "unknown"
    assert empty["dataCoverage"] == 0


def test_screen_rejects_invalid_address_with_400():
    app, _ = _screen_app()
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": ["not-a-solana-address"]})
    assert response.status_code == 400


def test_screen_requires_api_key():
    async def empty_db():
        yield object()

    app = create_app()
    app.dependency_overrides[get_db_session] = empty_db
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": [ADDRESS]})
    assert response.status_code == 401


def test_screen_returns_stable_503_when_unconfigured(monkeypatch):
    from credlayer.api.v1 import scores

    monkeypatch.setattr(
        scores, "get_settings", lambda: Settings(database_url="postgresql+asyncpg://example")
    )
    app, _ = _screen_app()
    with TestClient(app) as client:
        response = client.post("/api/v1/screen", json={"wallets": [ADDRESS]})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SCORING_UNAVAILABLE"
