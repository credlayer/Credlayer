"""Authentication dependencies for API-key protected endpoints."""

from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, Security, status
from fastapi.security import APIKeyHeader
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.deps import get_db_session
from credlayer.api.v1.api_keys import ApiKeyDB
from credlayer.core.config import get_settings
from credlayer.core.errors import ServiceUnavailableError

# Declares the X-API-Key scheme in OpenAPI so Swagger UI shows an Authorize button.
# auto_error=False keeps our own 401 bodies and the existing Bearer fallback.
api_key_header = APIKeyHeader(
    name="X-API-Key",
    scheme_name="ApiKeyAuth",
    description="API key sent in the X-API-Key header (Authorization: Bearer <key> also works).",
    auto_error=False,
)


async def require_api_key(
    db: Annotated[AsyncSession, Depends(get_db_session)],
    x_api_key: Annotated[str | None, Security(api_key_header)] = None,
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


def require_screening_api_key(
    request: Request,
    _scheme: Annotated[str | None, Security(api_key_header)] = None,
) -> bool:
    """Guard the screening endpoint with the shared SCREENING_API_KEY secret.

    401 when no key is presented or it is wrong, 503 when the server has no
    key configured. The key is never logged or echoed.
    """
    supplied = request.headers.get("x-api-key")
    authorization = request.headers.get("authorization", "")
    if not supplied and authorization.lower().startswith("bearer "):
        supplied = authorization[7:].strip()
    if not supplied:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API key required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    configured = get_settings().screening_api_key
    if configured is None or not configured.get_secret_value():
        raise ServiceUnavailableError(
            "Screening is not configured.", headers={"Retry-After": "60"}
        )
    if not hmac.compare_digest(
        supplied.encode("utf-8"), configured.get_secret_value().encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API key is invalid.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return True
