from __future__ import annotations

import hashlib
import hmac
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import Cookie, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.deps import get_db_session
from credlayer.core.config import get_settings
from credlayer.db.auth_models import AuthSessionDB


@dataclass(frozen=True)
class ConsolePrincipal:
    session_id: UUID
    wallet_address: str
    origin: str
    expires_at: datetime


def normalize_origin(value: str | None) -> str:
    if not value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An allowed browser origin is required.",
        )
    try:
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.netloc
            or parsed.username
            or parsed.password
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError
        origin = f"{parsed.scheme}://{parsed.netloc}"
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The browser origin is invalid.",
        ) from exc

    allowed = {configured.rstrip("/") for configured in get_settings().cors_origins}
    if origin not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The browser origin is not allowed.",
        )
    return origin


def require_session_owner(principal: ConsolePrincipal, wallet_address: str) -> None:
    if principal.wallet_address != wallet_address:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resource not found.")


async def require_console_session(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db_session)],
    token: Annotated[str | None, Cookie(alias="credlayer_session")] = None,
) -> ConsolePrincipal:
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A wallet session is required.",
        )
    origin = normalize_origin(request.headers.get("origin"))
    result = await db.execute(
        select(AuthSessionDB).where(
            AuthSessionDB.token_hash == hashlib.sha256(token.encode("utf-8")).hexdigest(),
            AuthSessionDB.revoked_at.is_(None),
            AuthSessionDB.expires_at > datetime.now(UTC),
        )
    )
    session = result.scalar_one_or_none()
    if session is None or not hmac.compare_digest(session.origin, origin):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The wallet session is invalid or expired.",
        )
    return ConsolePrincipal(
        session_id=session.id,
        wallet_address=session.wallet_address,
        origin=session.origin,
        expires_at=session.expires_at,
    )
