from __future__ import annotations

import hmac

from fastapi import HTTPException, Request, status

from credlayer.core.config import get_settings
from credlayer.core.errors import ServiceUnavailableError


def require_screening_api_key(request: Request) -> bool:
    supplied = request.headers.get("x-api-key")
    authorization = request.headers.get("authorization", "")
    if not supplied and authorization.lower().startswith("bearer "):
        supplied = authorization[7:].strip()
    if not supplied:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key required.")

    configured = get_settings().screening_api_key
    if configured is None:
        raise ServiceUnavailableError("Screening is not configured.")
    if not hmac.compare_digest(
        supplied.encode("utf-8"), configured.get_secret_value().encode("utf-8")
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="API key is invalid.")
    return True
