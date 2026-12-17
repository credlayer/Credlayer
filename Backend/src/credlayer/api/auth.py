"""Authentication dependencies for API-key protected endpoints."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.deps import get_db_session
from credlayer.api.v1.api_keys import ApiKeyDB


async def require_api_key(
    db: Annotated[AsyncSession, Depends(get_db_session)],
    x_api_key: Annotated[str | None, Header()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> ApiKeyDB:
    """Resolve an active, unexpired API key or reject the request."""
    presented = x_api_key
    if not presented and authorization and authorization.lower().startswith("bearer "):
        presented = authorization[7:].strip()
    if not presented:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="An API key is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    key_hash = hashlib.sha256(presented.strip().encode("utf-8")).hexdigest()
    result = await db.execute(select(ApiKeyDB).where(ApiKeyDB.key_hash == key_hash))
    api_key = result.scalar_one_or_none()
    if api_key is None or not api_key.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid API key.")
    if api_key.expires_at and api_key.expires_at <= datetime.now(UTC):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key has expired.")
    return api_key
