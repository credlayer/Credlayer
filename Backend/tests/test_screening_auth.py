import hashlib
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from credlayer.api.auth import require_api_key
from credlayer.api.deps import get_db_session

KEY = "test-only-key"


class FakeResult:
    def __init__(self, value):
        self.value = value

    def scalar_one_or_none(self):
        return self.value


class FakeDatabase:
    def __init__(self, api_key):
        self.api_key = api_key

    async def execute(self, statement):
        key_hash = next(iter(statement.compile().params.values()))
        expected_hash = hashlib.sha256(KEY.encode()).hexdigest()
        return FakeResult(self.api_key if key_hash == expected_hash else None)


def _client(api_key=None):
    if api_key is None:
        api_key = SimpleNamespace(is_active=True, expires_at=None)
    app = FastAPI()

    async def get_test_db():
        yield FakeDatabase(api_key)

    @app.get("/p")
    def protected(_api_key: object = Depends(require_api_key)):
        return {"ok": True}

    app.dependency_overrides[get_db_session] = get_test_db
    return TestClient(app)


def test_missing_key_is_401():
    assert _client().get("/p").status_code == 401


def test_wrong_key_is_401_and_not_echoed():
    r = _client().get("/p", headers={"X-API-Key": "nope"})
    assert r.status_code == 401
    assert KEY not in r.text


def test_correct_key_is_200():
    r = _client().get("/p", headers={"X-API-Key": KEY})
    assert r.status_code == 200


def test_inactive_key_is_401():
    api_key = SimpleNamespace(is_active=False, expires_at=None)
    assert _client(api_key).get("/p", headers={"X-API-Key": KEY}).status_code == 401


def test_expired_key_is_401():
    api_key = SimpleNamespace(
        is_active=True,
        expires_at=datetime.now(UTC) - timedelta(seconds=1),
    )
    assert _client(api_key).get("/p", headers={"X-API-Key": KEY}).status_code == 401


def test_openapi_declares_x_api_key_scheme():
    c = _client()
    spec = c.get("/openapi.json").json()
    scheme = spec["components"]["securitySchemes"]["ApiKeyAuth"]
    assert scheme == {**scheme, "type": "apiKey", "in": "header", "name": "X-API-Key"}
    assert spec["paths"]["/p"]["get"]["security"] == [{"ApiKeyAuth": []}]
    assert KEY not in c.get("/openapi.json").text
