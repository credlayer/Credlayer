"""Unified activity feed endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import ConsolePrincipal, require_console_session, require_session_owner
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.schemas.common import CamelModel

router = APIRouter(prefix="/activity", tags=["activity"])


# ---------------------------------------------------------------------------
# Database models
# ---------------------------------------------------------------------------
from sqlalchemy import Column, DateTime, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID

from credlayer.db.base import Base


class ActivityDB(Base):
    __tablename__ = "activity"

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    wallet_address = Column(String(64), nullable=False, index=True)
    event_type = Column(String(64), nullable=False)
    event_category = Column(String(32), nullable=False)
    title = Column(String(256), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(32), nullable=False)
    activity_metadata = Column("metadata", JSONB, nullable=True)
    error_details = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

EventCategory = Literal["signal", "credential", "connection", "score", "system"]
EventStatus = Literal["success", "pending", "failed", "error"]


class ActivityEvent(CamelModel):
    """Single activity event with status."""

    id: UUID
    wallet_address: str
    event_type: str
    event_category: EventCategory
    title: str
    description: str | None = None
    status: EventStatus
    metadata: dict | None = Field(default=None, validation_alias="activity_metadata")
    error_details: dict | None = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get(
    "/{wallet}",
    response_model=Envelope[list[ActivityEvent]],
    summary="Get activity feed",
    description="Unified event feed including errors and failures, not just successes",
)
async def get_activity(
    wallet: str,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    limit: int = Query(default=100, ge=1, le=1000),
) -> Envelope[list[ActivityEvent]]:
    """Get unified activity feed for a wallet with real error states."""

    require_session_owner(principal, wallet)

    result = await db.execute(
        select(ActivityDB)
        .where(ActivityDB.wallet_address == wallet)
        .order_by(ActivityDB.created_at.desc())
        .limit(limit)
    )
    activities = result.scalars().all()

    return ok([ActivityEvent.model_validate(a, from_attributes=True) for a in activities])
