import base64
from datetime import UTC, datetime

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from nacl.signing import SigningKey

from credlayer.api import auth_sessions, session_auth
from credlayer.api.auth_sessions import _verify_wallet_signature
from credlayer.api.deps import get_db_session
from credlayer.core.config import Settings
from credlayer.db.auth_models import AuthNonceDB, AuthSessionDB
from credlayer.main import create_app


def test_default_cors_origins_include_production_frontend():
    origins = Settings(_env_file=None).cors_origins

    assert "https://www.credlayer.org" in origins
    assert "https://credlayer.org" in origins
    assert "https://credlayer.vercel.app" in origins
    assert "*" not in origins


def _base58(value: bytes) -> str:
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    zeroes = len(value) - len(value.lstrip(b"\0"))
    number = int.from_bytes(value, "big")
    encoded = ""
    while number:
        number, remainder = divmod(number, 58)
        encoded = alphabet[remainder] + encoded
    return "1" * zeroes + (encoded or ("" if zeroes else "1"))


def test_wallet_signature_verifies_message_bytes():
    signing_key = SigningKey.generate()
    wallet = _base58(bytes(signing_key.verify_key))
    message = "example SIWS challenge"
    signature = base64.b64encode(signing_key.sign(message.encode()).signature).decode()

    assert _verify_wallet_signature(wallet, message, signature)
    assert not _verify_wallet_signature(wallet, message + " altered", signature)


@pytest.mark.parametrize("signature", ["not-base64", base64.b64encode(b"short").decode()])
def test_wallet_signature_rejects_malformed_signature(signature):
    signing_key = SigningKey.generate()
    wallet = _base58(bytes(signing_key.verify_key))

    assert not _verify_wallet_signature(wallet, "challenge", signature)


def test_origin_must_match_exact_allowlist(monkeypatch):
    monkeypatch.setattr(
        session_auth,
        "get_settings",
        lambda: Settings(cors_origins=["https://console.example"]),
    )

    assert session_auth.normalize_origin("https://console.example/") == "https://console.example"
    with pytest.raises(HTTPException) as exc_info:
        session_auth.normalize_origin("https://attacker.example")
    assert exc_info.value.status_code == 403


class FakeResult:
    def __init__(self, value=None, rowcount=0):
        self.value = value
        self.rowcount = rowcount

    def scalar_one_or_none(self):
        return self.value


class FakeDatabase:
    def __init__(self):
        self.challenge = None
        self.session = None

    async def scalar(self, _statement):
        if self.challenge and self.challenge.consumed_at is None:
            return self.challenge
        return 0 if self.challenge is None else None

    async def execute(self, statement):
        sql = str(statement).lower()
        if "update auth_nonces" in sql:
            self.challenge.consumed_at = datetime.now(UTC)
            return FakeResult(rowcount=1)
        if "select auth_sessions" in sql:
            token_hash = next(iter(statement.compile().params.values()))
            if self.session and self.session.token_hash == token_hash:
                return FakeResult(self.session)
        return FakeResult()

    def add(self, item):
        if isinstance(item, AuthNonceDB):
            self.challenge = item
        elif isinstance(item, AuthSessionDB):
            self.session = item

    async def commit(self):
        return None


def test_siws_nonce_login_creates_origin_bound_session_and_rejects_replay(monkeypatch):
    origin = "http://localhost:3000"
    settings = Settings(
        cors_origins=[origin],
        siws_chain_id="solana:devnet",
        environment="development",
    )
    monkeypatch.setattr(auth_sessions, "get_settings", lambda: settings)
    monkeypatch.setattr(session_auth, "get_settings", lambda: settings)
    database = FakeDatabase()

    async def get_test_db():
        yield database

    app = create_app()
    app.dependency_overrides[get_db_session] = get_test_db
    signing_key = SigningKey.generate()
    wallet = _base58(bytes(signing_key.verify_key))
    with TestClient(app) as client:
        nonce_response = client.post(
            "/api/v1/auth/nonce",
            json={"walletAddress": wallet},
            headers={"Origin": origin},
        )
        challenge = nonce_response.json()["data"]
        signature = base64.b64encode(
            signing_key.sign(challenge["message"].encode()).signature
        ).decode()
        login = {
            "walletAddress": wallet,
            "nonce": challenge["nonce"],
            "message": challenge["message"],
            "signature": base64.b64encode(b"\0" * 64).decode(),
        }
        rejected = client.post(
            "/api/v1/auth/verify",
            json=login,
            headers={"Origin": origin},
        )
        login["signature"] = signature
        verified = client.post(
            "/api/v1/auth/verify",
            json=login,
            headers={"Origin": origin},
        )
        session = client.get("/api/v1/auth/me", headers={"Origin": origin})
        replay = client.post(
            "/api/v1/auth/verify",
            json=login,
            headers={"Origin": origin},
        )

    assert nonce_response.status_code == 200
    assert rejected.status_code == 401
    assert verified.status_code == 200
    assert verified.json()["data"]["walletAddress"] == wallet
    assert "HttpOnly" in verified.headers["set-cookie"]
    assert "Max-Age=86400" in verified.headers["set-cookie"]
    assert session.status_code == 200
    assert session.json()["data"]["walletAddress"] == wallet
    assert replay.status_code == 401
