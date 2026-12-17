"""Launchpad campaign wallet submission and screening status APIs."""

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import Field, field_validator
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import require_api_key
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.api.v1.api_keys import ApiKeyDB
from credlayer.db.base import Base
from credlayer.schemas.common import CamelModel
from credlayer.services.sybil import is_solana_wallet_address

logger = structlog.get_logger(__name__)
router = APIRouter(prefix="/campaigns", tags=["campaigns"])


class CampaignDB(Base):
    __tablename__ = "campaigns"

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    owner_wallet = Column(String(64), nullable=False, index=True)
    name = Column(String(256), nullable=False)
    description = Column(Text, nullable=True)
    screening_status = Column(String(32), nullable=False, default="not_started")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class CampaignWalletDB(Base):
    __tablename__ = "campaign_wallets"
    __table_args__ = (
        UniqueConstraint("campaign_id", "address", name="uq_campaign_wallet_address"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    campaign_id = Column(
        PGUUID, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True
    )
    address = Column(String(44), nullable=False)
    screening_status = Column(String(32), nullable=False, default="not_assessed")
    assessment = Column(JSONB, nullable=False, default=dict)
    review_decision = Column(JSONB, nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class CreateCampaignRequest(CamelModel):
    name: str = Field(min_length=1, max_length=256)
    description: str | None = Field(default=None, max_length=4000)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Campaign name cannot be blank.")
        return value


class ImportWalletsRequest(CamelModel):
    addresses: list[str] = Field(min_length=1, max_length=1000)

    @field_validator("addresses")
    @classmethod
    def validate_wallets(cls, addresses: list[str]) -> list[str]:
        for address in addresses:
            if not is_solana_wallet_address(address):
                raise ValueError(f"Invalid Solana wallet address: {address!r}")
        return addresses


class Campaign(CamelModel):
    id: UUID
    name: str
    description: str | None
    screening_status: str
    created_at: datetime
    updated_at: datetime


class CampaignWallet(CamelModel):
    id: UUID
    campaign_id: UUID
    address: str
    screening_status: str
    assessment: dict
    submitted_at: datetime
    review_decision: dict | None = None


class ImportWalletsResult(CamelModel):
    campaign_id: UUID
    submitted: int
    added: int
    duplicates: int
    total_wallets: int


class ReviewDecisionRequest(CamelModel):
    decision: str = Field(pattern=r"^(approve|flag|exclude_pending_review|unknown)$")
    reviewer: str = Field(min_length=1, max_length=256)
    rationale: str = Field(min_length=1, max_length=4000)


async def _campaign_for_owner(db: AsyncSession, campaign_id: UUID, owner_wallet: str) -> CampaignDB:
    result = await db.execute(
        select(CampaignDB).where(
            CampaignDB.id == campaign_id,
            CampaignDB.owner_wallet == owner_wallet,
        )
    )
    campaign = result.scalar_one_or_none()
    if campaign is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    return campaign


@router.post("", response_model=Envelope[Campaign], status_code=status.HTTP_201_CREATED)
async def create_campaign(
    body: CreateCampaignRequest,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[Campaign]:
    campaign = CampaignDB(
        owner_wallet=api_key.owner_wallet,
        name=body.name,
        description=body.description,
    )
    db.add(campaign)
    await db.commit()
    await db.refresh(campaign)
    logger.info("campaign_created", campaign_id=str(campaign.id), owner_wallet=api_key.owner_wallet)
    return ok(Campaign.model_validate(campaign, from_attributes=True))


@router.get("", response_model=Envelope[list[Campaign]])
async def list_campaigns(
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> Envelope[list[Campaign]]:
    result = await db.execute(
        select(CampaignDB)
        .where(CampaignDB.owner_wallet == api_key.owner_wallet)
        .order_by(CampaignDB.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    return ok([Campaign.model_validate(row, from_attributes=True) for row in result.scalars()])


@router.get("/{campaign_id}", response_model=Envelope[Campaign])
async def get_campaign(
    campaign_id: UUID,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[Campaign]:
    campaign = await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    return ok(Campaign.model_validate(campaign, from_attributes=True))


@router.post(
    "/{campaign_id}/wallets/import",
    response_model=Envelope[ImportWalletsResult],
    status_code=status.HTTP_201_CREATED,
)
async def import_wallets(
    campaign_id: UUID,
    body: ImportWalletsRequest,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[ImportWalletsResult]:
    await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    unique_addresses = list(dict.fromkeys(body.addresses))
    result = await db.execute(
        select(CampaignWalletDB.address).where(
            CampaignWalletDB.campaign_id == campaign_id,
            CampaignWalletDB.address.in_(unique_addresses),
        )
    )
    existing = set(result.scalars())
    added_addresses = [address for address in unique_addresses if address not in existing]
    db.add_all(
        [
            CampaignWalletDB(
                campaign_id=campaign_id,
                address=address,
                screening_status="not_assessed",
                assessment={
                    "status": "unknown",
                    "observed_facts": [],
                    "derived_signals": [],
                    "risk_assessment": None,
                    "limitations": ["Real Solana activity has not been collected."],
                },
            )
            for address in added_addresses
        ]
    )
    await db.commit()
    total_result = await db.execute(
        select(CampaignWalletDB.id).where(CampaignWalletDB.campaign_id == campaign_id)
    )
    total_wallets = len(total_result.scalars().all())
    duplicates = len(body.addresses) - len(added_addresses)
    logger.info(
        "campaign_wallets_imported",
        campaign_id=str(campaign_id),
        submitted=len(body.addresses),
        added=len(added_addresses),
        duplicates=duplicates,
    )
    return ok(
        ImportWalletsResult(
            campaign_id=campaign_id,
            submitted=len(body.addresses),
            added=len(added_addresses),
            duplicates=duplicates,
            total_wallets=total_wallets,
        )
    )


@router.get("/{campaign_id}/wallets", response_model=Envelope[list[CampaignWallet]])
async def list_campaign_wallets(
    campaign_id: UUID,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
) -> Envelope[list[CampaignWallet]]:
    await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    result = await db.execute(
        select(CampaignWalletDB)
        .where(CampaignWalletDB.campaign_id == campaign_id)
        .order_by(CampaignWalletDB.submitted_at, CampaignWalletDB.address)
        .offset(offset)
        .limit(limit)
    )
    return ok(
        [CampaignWallet.model_validate(row, from_attributes=True) for row in result.scalars()]
    )


@router.post("/{campaign_id}/screening/run", response_model=Envelope[Campaign])
async def run_campaign_screening(
    campaign_id: UUID,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[Campaign]:
    campaign = await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    campaign.screening_status = "unavailable"
    campaign.updated_at = datetime.now(UTC)
    result = await db.execute(
        select(CampaignWalletDB).where(CampaignWalletDB.campaign_id == campaign_id)
    )
    for wallet in result.scalars():
        wallet.screening_status = "unknown"
        wallet.assessment = {
            "status": "unknown",
            "observed_facts": [],
            "derived_signals": [],
            "risk_assessment": None,
            "limitations": [
                "No real Solana RPC transaction data was collected.",
                "This result is not a legitimacy or fraud determination.",
            ],
        }
    await db.commit()
    await db.refresh(campaign)
    logger.info(
        "campaign_screening_unavailable",
        campaign_id=str(campaign_id),
        reason="real_solana_data_not_configured",
    )
    return ok(Campaign.model_validate(campaign, from_attributes=True))


@router.patch(
    "/{campaign_id}/wallets/{wallet_id}/review",
    response_model=Envelope[CampaignWallet],
)
async def review_campaign_wallet(
    campaign_id: UUID,
    wallet_id: UUID,
    body: ReviewDecisionRequest,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[CampaignWallet]:
    await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    result = await db.execute(
        select(CampaignWalletDB).where(
            CampaignWalletDB.id == wallet_id,
            CampaignWalletDB.campaign_id == campaign_id,
        )
    )
    wallet = result.scalar_one_or_none()
    if wallet is None:
        raise HTTPException(status_code=404, detail="Campaign wallet not found.")
    wallet.review_decision = {
        "decision": body.decision,
        "reviewer": body.reviewer,
        "rationale": body.rationale,
        "recorded_at": datetime.now(UTC).isoformat(),
    }
    await db.commit()
    await db.refresh(wallet)
    logger.info(
        "campaign_wallet_reviewed",
        campaign_id=str(campaign_id),
        wallet_id=str(wallet_id),
        decision=body.decision,
    )
    return ok(CampaignWallet.model_validate(wallet, from_attributes=True))


@router.get("/{campaign_id}/export")
async def export_campaign(
    campaign_id: UUID,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[dict]:
    campaign = await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    result = await db.execute(
        select(CampaignWalletDB)
        .where(CampaignWalletDB.campaign_id == campaign_id)
        .order_by(CampaignWalletDB.address)
    )
    wallets = [CampaignWallet.model_validate(row, from_attributes=True) for row in result.scalars()]
    return ok(
        {
            "campaign": Campaign.model_validate(campaign, from_attributes=True),
            "wallets": wallets,
            "assessment_notice": ("Unassessed wallets are unknown, not legitimate or fraudulent."),
        }
    )


@router.get("/{campaign_id}/export.csv")
async def export_campaign_csv(
    campaign_id: UUID,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> StreamingResponse:
    await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    result = await db.execute(
        select(CampaignWalletDB)
        .where(CampaignWalletDB.campaign_id == campaign_id)
        .order_by(CampaignWalletDB.address)
    )
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        ["address", "screening_status", "assessment_status", "review_decision", "limitation"]
    )
    for wallet in result.scalars():
        assessment = wallet.assessment or {}
        writer.writerow(
            [
                wallet.address,
                wallet.screening_status,
                assessment.get("status", "unknown"),
                (wallet.review_decision or {}).get("decision", ""),
                "No real Solana RPC transaction data was collected.",
            ]
        )
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="campaign-{campaign_id}.csv"'},
    )
