import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from credlayer.api import auth
from credlayer.api.auth import require_screening_api_key
from credlayer.core.config import Settings
from credlayer.core.errors import CredLayerError

KEY = "test-only-key"


def _client(monkeypatch, key):
    monkeypatch.setattr(auth, "get_settings", lambda: Settings(screening_api_key=key))
    app = FastAPI()

    @app.exception_handler(CredLayerError)
    async def _handler(_request, exc):
        from fastapi.responses import JSONResponse

        return JSONResponse(
            {"error": {"code": exc.code}}, status_code=exc.status_code, headers=exc.headers
        )

    @app.get("/p")
    def protected(_: bool = Depends(require_screening_api_key)):
        return {"ok": True}

    return TestClient(app)


def test_missing_key_is_401(monkeypatch):
    assert _client(monkeypatch, KEY).get("/p").status_code == 401


def test_wrong_key_is_401_and_not_echoed(monkeypatch):
    r = _client(monkeypatch, KEY).get("/p", headers={"X-API-Key": "nope"})
    assert r.status_code == 401
    assert KEY not in r.text


def test_correct_key_is_200(monkeypatch):
    r = _client(monkeypatch, KEY).get("/p", headers={"X-API-Key": KEY})
    assert r.status_code == 200


@pytest.mark.parametrize("key", [None, ""])
def test_unconfigured_is_503_with_generic_code(monkeypatch, key):
    r = _client(monkeypatch, key).get("/p", headers={"X-API-Key": "anything"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "SCORING_UNAVAILABLE"
    assert r.headers["retry-after"]


def test_openapi_declares_x_api_key_scheme(monkeypatch):
    c = _client(monkeypatch, KEY)
    spec = c.get("/openapi.json").json()
    scheme = spec["components"]["securitySchemes"]["ApiKeyAuth"]
    assert scheme == {**scheme, "type": "apiKey", "in": "header", "name": "X-API-Key"}
    assert spec["paths"]["/p"]["get"]["security"] == [{"ApiKeyAuth": []}]
    assert KEY not in c.get("/openapi.json").text
