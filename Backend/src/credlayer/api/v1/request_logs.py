"""Developer request logs endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Column, DateTime, Integer, String, Text, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import ConsolePrincipal, require_console_session, require_session_owner
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.db.base import Base
from credlayer.schemas.common import CamelModel

router = APIRouter(prefix="/developer", tags=["developer"])
stats_router = APIRouter(prefix="/request-logs", tags=["request-logs"])


class RequestLogDB(Base):
    __tablename__ = "request_logs"

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    api_key_id = Column(PGUUID, nullable=True, index=True)
    owner_wallet = Column(String(64), nullable=False, index=True)
    method = Column(String(16), nullable=False)
    endpoint = Column(String(512), nullable=False)
    status_code = Column(Integer, nullable=False)
    request_headers = Column(JSONB, nullable=True)
    request_body = Column(JSONB, nullable=True)
    response_body = Column(JSONB, nullable=True)
    error_message = Column(Text, nullable=True)
    duration_ms = Column(Integer, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


RequestStatus = Literal["success", "error", "unauthorized", "rate_limited", "invalid"]


class RequestLog(CamelModel):
    """Single API request log entry with real error responses."""

    id: UUID
    api_key_id: UUID | None = None
    owner_wallet: str
    method: str
    endpoint: str
    status_code: int
    request_headers: dict | None = None
    request_body: dict | None = None
    response_body: dict | None = None
    error_message: str | None = None
    duration_ms: int | None = None
    ip_address: str | None = None
    created_at: datetime

    @property
    def status(self) -> RequestStatus:
        """Derive status from status_code."""
        if self.status_code == 401 or self.status_code == 403:
            return "unauthorized"
        elif self.status_code == 429:
            return "rate_limited"
        elif 400 <= self.status_code < 500:
            return "invalid"
        elif self.status_code >= 500:
            return "error"
        else:
            return "success"


class RequestLogStats(CamelModel):
    """Aggregate request counts for the developer dashboard."""

    total_requests: int
    successful: int
    errors: int
    unauthorized: int
    rate_limited: int


@stats_router.get(
    "/stats/{owner_wallet}",
    response_model=Envelope[RequestLogStats],
    summary="Get request log stats",
    description="Aggregate request counts for the developer dashboard",
)
async def get_request_log_stats(
    owner_wallet: str,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[RequestLogStats]:
    require_session_owner(principal, owner_wallet)
    result = await db.execute(
        select(RequestLogDB.status_code).where(RequestLogDB.owner_wallet == owner_wallet)
    )
    codes = [row[0] for row in result.all()]

    return ok(
        RequestLogStats(
            total_requests=len(codes),
            successful=sum(1 for code in codes if 200 <= code < 300),
            errors=sum(1 for code in codes if code >= 400),
            unauthorized=sum(1 for code in codes if code in (401, 403)),
            rate_limited=sum(1 for code in codes if code == 429),
        )
    )


@router.get(
    "/requests",
    response_model=Envelope[list[RequestLog]],
    summary="Get API request log",
    description="Real API call log including 401/429/invalid key errors",
)
async def get_request_logs(
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    owner_wallet: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=1000),
) -> Envelope[list[RequestLog]]:
    """Get API request logs with real error responses."""

    if owner_wallet is not None:
        require_session_owner(principal, owner_wallet)

    result = await db.execute(
        select(RequestLogDB)
        .where(RequestLogDB.owner_wallet == principal.wallet_address)
        .order_by(RequestLogDB.created_at.desc())
        .limit(limit)
    )
    logs = result.scalars().all()

    return ok([RequestLog.model_validate(log, from_attributes=True) for log in logs])
