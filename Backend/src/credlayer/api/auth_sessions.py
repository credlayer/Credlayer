from __future__ import annotations

import base64
import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlsplit

import structlog
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from nacl.exceptions import BadSignatureError
from nacl.signing import VerifyKey
from pydantic import Field, field_validator
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.api.session_auth import ConsolePrincipal, normalize_origin, require_console_session
from credlayer.core.config import get_settings
from credlayer.db.auth_models import AuthNonceDB, AuthSessionDB
from credlayer.schemas.common import CamelModel
from credlayer.sybil.address import is_solana_address

logger = structlog.get_logger(__name__)

router = APIRouter(prefix="/auth", tags=["authentication"])
SESSION_COOKIE_NAME = "credlayer_session"
NONCE_TTL_SECONDS = 300
SESSION_TTL_SECONDS = 24 * 60 * 60
MAX_NONCES_PER_WALLET_PER_MINUTE = 10


class NonceRequest(CamelModel):
    wallet_address: str

    @field_validator("wallet_address")
    @classmethod
    def validate_wallet(cls, value: str) -> str:
        if not is_solana_address(value):
            raise ValueError("A valid Solana wallet address is required.")
        return value


class NonceResponse(CamelModel):
    wallet_address: str
    nonce: str
    message: str
    expires_at: datetime


class SessionLoginRequest(CamelModel):
    wallet_address: str
    nonce: str = Field(min_length=32, max_length=64)
    message: str = Field(min_length=1, max_length=2048)
    signature: str = Field(min_length=80, max_length=100)

    @field_validator("wallet_address")
    @classmethod
    def validate_wallet(cls, value: str) -> str:
        if not is_solana_address(value):
            raise ValueError("A valid Solana wallet address is required.")
        return value


class SessionResponse(CamelModel):
    wallet_address: str
    expires_at: datetime


def _format_timestamp(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _siws_message(
    *, wallet: str, origin: str, nonce: str, issued_at: datetime, expires_at: datetime
) -> str:
    domain = urlsplit(origin).netloc
    chain_id = get_settings().siws_chain_id
    return (
        f"{domain} wants you to sign in with your Solana account:\n"
        f"{wallet}\n\n"
        "Sign in to CredLayer.\n\n"
        f"URI: {origin}\n"
        "Version: 1\n"
        f"Chain ID: {chain_id}\n"
        f"Nonce: {nonce}\n"
        f"Issued At: {_format_timestamp(issued_at)}\n"
        f"Expiration Time: {_format_timestamp(expires_at)}"
    )


def _decode_base58(value: str) -> bytes:
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    number = 0
    for character in value:
        try:
            digit = alphabet.index(character)
        except ValueError as exc:
            raise ValueError("Invalid base58 value.") from exc
        number = number * 58 + digit
    body = number.to_bytes((number.bit_length() + 7) // 8, "big") if number else b""
    leading_zeroes = len(value) - len(value.lstrip("1"))
    return b"\x00" * leading_zeroes + body


def _verify_wallet_signature(wallet: str, message: str, signature: str) -> bool:
    try:
        public_key = _decode_base58(wallet)
        signature_bytes = base64.b64decode(signature, validate=True)
        if len(public_key) != 32 or len(signature_bytes) != 64:
            return False
        VerifyKey(public_key).verify(message.encode("utf-8"), signature_bytes)
        return True
    except (ValueError, BadSignatureError):
        return False


def _set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    production = settings.environment.lower() == "production"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=production,
        samesite="none" if production else "lax",
        path=settings.api_v1_prefix.rstrip("/") or "/",
    )


@router.post("/nonce", response_model=Envelope[NonceResponse])
async def create_nonce(
    body: NonceRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[NonceResponse]:
    origin = normalize_origin(request.headers.get("origin"))
    now = datetime.now(UTC)
    recent = await db.scalar(
        select(func.count())
        .select_from(AuthNonceDB)
        .where(
            AuthNonceDB.wallet_address == body.wallet_address,
            AuthNonceDB.issued_at >= now - timedelta(minutes=1),
        )
    )
    if recent is not None and recent >= MAX_NONCES_PER_WALLET_PER_MINUTE:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many sign-in challenges were requested.",
            headers={"Retry-After": "60"},
        )

    await db.execute(delete(AuthNonceDB).where(AuthNonceDB.expires_at <= now))
    await db.execute(
        delete(AuthSessionDB).where(
            or_(
                AuthSessionDB.expires_at <= now,
                AuthSessionDB.revoked_at <= now,
            )
        )
    )
    expires_at = now + timedelta(seconds=NONCE_TTL_SECONDS)
    nonce = secrets.token_hex(16)
    message = _siws_message(
        wallet=body.wallet_address,
        origin=origin,
        nonce=nonce,
        issued_at=now,
        expires_at=expires_at,
    )
    db.add(
        AuthNonceDB(
            wallet_address=body.wallet_address,
            nonce=nonce,
            origin=origin,
            issued_at=now,
            expires_at=expires_at,
        )
    )
    await db.commit()
    return ok(
        NonceResponse(
            wallet_address=body.wallet_address,
            nonce=nonce,
            message=message,
            expires_at=expires_at,
        )
    )


@router.post("/verify", response_model=Envelope[SessionResponse])
async def verify_signature(
    body: SessionLoginRequest,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[SessionResponse]:
    origin = normalize_origin(request.headers.get("origin"))
    now = datetime.now(UTC)
    challenge = await db.scalar(
        select(AuthNonceDB).where(
            AuthNonceDB.wallet_address == body.wallet_address,
            AuthNonceDB.nonce == body.nonce,
            AuthNonceDB.origin == origin,
            AuthNonceDB.consumed_at.is_(None),
            AuthNonceDB.expires_at > now,
        )
    )
    if challenge is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The sign-in challenge is invalid, expired, or already used.",
        )

    expected_message = _siws_message(
        wallet=challenge.wallet_address,
        origin=challenge.origin,
        nonce=challenge.nonce,
        issued_at=challenge.issued_at,
        expires_at=challenge.expires_at,
    )
    if body.message != expected_message or not _verify_wallet_signature(
        body.wallet_address, expected_message, body.signature
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The wallet signature is invalid.",
        )

    consumed = await db.execute(
        update(AuthNonceDB)
        .where(
            AuthNonceDB.id == challenge.id,
            AuthNonceDB.consumed_at.is_(None),
            AuthNonceDB.expires_at > now,
        )
        .values(consumed_at=now)
    )
    if consumed.rowcount != 1:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The sign-in challenge has already been used.",
        )

    token = secrets.token_urlsafe(32)
    expires_at = now + timedelta(seconds=SESSION_TTL_SECONDS)
    db.add(
        AuthSessionDB(
            wallet_address=body.wallet_address,
            token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
            origin=origin,
            expires_at=expires_at,
        )
    )
    await db.commit()
    _set_session_cookie(response, token)
    logger.info("wallet_session_created", wallet=body.wallet_address)
    return ok(SessionResponse(wallet_address=body.wallet_address, expires_at=expires_at))


@router.get("/me", response_model=Envelope[SessionResponse])
async def get_session(
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
) -> Envelope[SessionResponse]:
    return ok(
        SessionResponse(
            wallet_address=principal.wallet_address,
            expires_at=principal.expires_at,
        )
    )


@router.delete("/session", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(
    response: Response,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    await db.execute(
        update(AuthSessionDB)
        .where(AuthSessionDB.id == principal.session_id, AuthSessionDB.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    await db.commit()
    settings = get_settings()
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path=settings.api_v1_prefix.rstrip("/") or "/",
        secure=settings.environment.lower() == "production",
        httponly=True,
        samesite="none" if settings.environment.lower() == "production" else "lax",
    )
    return response
