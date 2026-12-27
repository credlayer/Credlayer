"""Webhook registration and management endpoints."""
from __future__ import annotations

from datetime import datetime, UTC
from typing import Annotated, Literal
from uuid import UUID

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import ConsolePrincipal, require_console_session, require_session_owner
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.schemas.common import CamelModel

logger = structlog.get_logger(__name__)

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


# ---------------------------------------------------------------------------
# Database models
# ---------------------------------------------------------------------------
from sqlalchemy import Column, String, Boolean, DateTime
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID, ARRAY
from credlayer.db.base import Base


class WebhookDB(Base):
    __tablename__ = "webhooks"
    
    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    owner_wallet = Column(String(64), nullable=False, index=True)
    url = Column(String(512), nullable=False)
    event_types = Column(ARRAY(String), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    secret = Column(String(128), nullable=True)
    webhook_metadata = Column(JSONB, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

EventType = Literal["score_change", "credential_verified", "risk_flag", "connection_added"]


class Webhook(CamelModel):
    """Registered webhook configuration."""
    
    id: UUID
    owner_wallet: str
    url: str
    event_types: list[str]
    is_active: bool
    secret_configured: bool
    metadata: dict | None = None
    created_at: datetime
    updated_at: datetime


class RegisterWebhookRequest(CamelModel):
    """Request body to register webhook."""
    
    owner_wallet: str
    url: str
    event_types: list[EventType]
    secret: str | None = None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post(
    "",
    response_model=Envelope[Webhook],
    summary="Register webhook",
    description="Register webhook URL with event types",
    status_code=status.HTTP_201_CREATED,
)
async def register_webhook(
    body: RegisterWebhookRequest,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[Webhook]:
    """Register a new webhook."""
    
    require_session_owner(principal, body.owner_wallet)
    
    webhook = WebhookDB(
        owner_wallet=principal.wallet_address,
        url=body.url,
        event_types=body.event_types,
        is_active=True,
        secret=body.secret,
    )
    
    db.add(webhook)
    await db.commit()
    await db.refresh(webhook)
    
    logger.info("webhook_registered", id=str(webhook.id))
    
    return ok(_webhook_response(webhook))


@router.get(
    "",
    response_model=Envelope[list[Webhook]],
    summary="List webhooks",
    description="List all webhooks for authenticated user",
)
async def list_webhooks(
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    owner_wallet: str | None = Query(default=None),
) -> Envelope[list[Webhook]]:
    """List all webhooks for a wallet."""
    
    if owner_wallet is not None:
        require_session_owner(principal, owner_wallet)
    
    result = await db.execute(
        select(WebhookDB)
        .where(WebhookDB.owner_wallet == principal.wallet_address)
        .order_by(WebhookDB.created_at.desc())
    )
    webhooks = result.scalars().all()
    
    return ok([_webhook_response(webhook) for webhook in webhooks])


@router.delete(
    "/{webhook_id}",
    response_model=Envelope[dict],
    summary="Delete webhook",
    description="Remove webhook registration",
)
async def delete_webhook(
    webhook_id: UUID,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[dict]:
    """Delete a webhook."""
    
    logger.info("delete_webhook", webhook_id=str(webhook_id))
    
    result = await db.execute(
        select(WebhookDB).where(
            WebhookDB.id == webhook_id,
            WebhookDB.owner_wallet == principal.wallet_address,
        )
    )
    webhook = result.scalar_one_or_none()
    
    if not webhook:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Webhook not found.",
        )
    
    await db.delete(webhook)
    await db.commit()
    
    logger.info("webhook_deleted", webhook_id=str(webhook_id))
    
    return ok({"deleted": True, "webhook_id": str(webhook_id)})


def _webhook_response(webhook: WebhookDB) -> Webhook:
    return Webhook(
        id=webhook.id,
        owner_wallet=webhook.owner_wallet,
        url=webhook.url,
        event_types=webhook.event_types,
        is_active=webhook.is_active,
        secret_configured=bool(webhook.secret),
        metadata=webhook.webhook_metadata,
        created_at=webhook.created_at,
        updated_at=webhook.updated_at,
    )
