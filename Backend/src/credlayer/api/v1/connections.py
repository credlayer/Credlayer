"""Trust connections graph endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import ConsolePrincipal, require_console_session, require_session_owner
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.schemas.common import CamelModel

router = APIRouter(prefix="/connections", tags=["connections"])


# ---------------------------------------------------------------------------
# Database models
# ---------------------------------------------------------------------------
from sqlalchemy import Column, DateTime, Float, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID

from credlayer.db.base import Base


class ConnectionDB(Base):
    __tablename__ = "connections"

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    from_wallet = Column(String(64), nullable=False, index=True)
    to_wallet = Column(String(64), nullable=False, index=True)
    connection_type = Column(String(32), nullable=False)
    trust_weight = Column(Float, nullable=False, default=0.5)
    status = Column(String(32), nullable=False, default="active")
    connection_metadata = Column("metadata", JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

ConnectionType = Literal["direct_transaction", "multi_hop", "shared_protocol", "social"]
ConnectionStatus = Literal["active", "inactive", "flagged"]


class Connection(CamelModel):
    """Single trust connection in the graph."""

    id: UUID
    from_wallet: str
    to_wallet: str
    connection_type: ConnectionType
    trust_weight: float
    status: ConnectionStatus
    metadata: dict | None = Field(default=None, validation_alias="connection_metadata")
    created_at: datetime
    updated_at: datetime


class ConnectionsGraph(CamelModel):
    """Trust connections graph for a wallet."""

    wallet: str
    total_connections: int
    outgoing: list[Connection]
    incoming: list[Connection]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get(
    "/{wallet}",
    response_model=Envelope[ConnectionsGraph],
    summary="Get trust connections graph",
    description="Retrieve all trust connections (incoming and outgoing) for a wallet",
)
async def get_connections(
    wallet: str,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[ConnectionsGraph]:
    """Get the trust connections graph for a wallet."""

    require_session_owner(principal, wallet)

    # Get outgoing connections
    outgoing_result = await db.execute(
        select(ConnectionDB)
        .where(ConnectionDB.from_wallet == wallet)
        .where(ConnectionDB.status == "active")
        .order_by(ConnectionDB.trust_weight.desc())
    )
    outgoing = outgoing_result.scalars().all()

    # Get incoming connections
    incoming_result = await db.execute(
        select(ConnectionDB)
        .where(ConnectionDB.to_wallet == wallet)
        .where(ConnectionDB.status == "active")
        .order_by(ConnectionDB.trust_weight.desc())
    )
    incoming = incoming_result.scalars().all()

    total = len(outgoing) + len(incoming)

    graph = ConnectionsGraph(
        wallet=wallet,
        total_connections=total,
        outgoing=[Connection.model_validate(c, from_attributes=True) for c in outgoing],
        incoming=[Connection.model_validate(c, from_attributes=True) for c in incoming],
    )

    return ok(graph)
