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
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.auth import ConsolePrincipal, require_api_key, require_console_session
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.api.v1.api_keys import ApiKeyDB
from credlayer.api.v1.scores import ScreenRequest, screen_wallets
from credlayer.core.config import get_settings
from credlayer.core.errors import ServiceUnavailableError
from credlayer.db.base import Base
from credlayer.schemas.common import CamelModel
from credlayer.services.sybil import is_solana_wallet_address
from credlayer.sybil.attestations import attestations_configured
from credlayer.sybil.models import SignalThresholds

logger = structlog.get_logger(__name__)
router = APIRouter(prefix="/campaigns", tags=["campaigns"])


def _safe_csv_value(value: object) -> str:
    text = "" if value is None else str(value)
    return f"'{text}" if text.startswith(("=", "+", "-", "@")) else text


class CampaignDB(Base):
    __tablename__ = "campaigns"

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    owner_wallet = Column(String(64), nullable=False, index=True)
    name = Column(String(256), nullable=False)
    description = Column(Text, nullable=True)
    campaign_started_at = Column(DateTime(timezone=True), nullable=True)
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
    screened_at = Column(DateTime(timezone=True), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class ScreeningRunDB(Base):
    __tablename__ = "screening_runs"
    __table_args__ = (
        Index("ix_screening_runs_campaign_created", "campaign_id", "created_at"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    campaign_id = Column(
        PGUUID, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False
    )
    status = Column(String(32), nullable=False)
    result = Column(JSONB, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class CampaignWalletReviewDB(Base):
    __tablename__ = "campaign_wallet_reviews"
    __table_args__ = (
        Index("ix_campaign_wallet_reviews_wallet_reviewed", "campaign_wallet_id", "reviewed_at"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    campaign_wallet_id = Column(
        PGUUID, ForeignKey("campaign_wallets.id", ondelete="CASCADE"), nullable=False
    )
    decision = Column(String(32), nullable=False)
    reviewer_wallet = Column(String(44), nullable=False)
    rationale = Column(Text, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class CreateCampaignRequest(CamelModel):
    name: str = Field(min_length=1, max_length=256)
    description: str | None = Field(default=None, max_length=4000)
    campaign_started_at: datetime | None = None

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Campaign name cannot be blank.")
        return value


class UpdateCampaignRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=256)
    description: str | None = Field(default=None, max_length=4000)
    campaign_started_at: datetime | None = None

    @field_validator("name")
    @classmethod
    def update_name_must_not_be_blank(cls, value: str | None) -> str | None:
        if value is None:
            return value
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
    campaign_started_at: datetime | None = None
    screening_status: str
    latest_screening: dict | None = None
    created_at: datetime
    updated_at: datetime


class CampaignWallet(CamelModel):
    id: UUID
    campaign_id: UUID
    address: str
    screening_status: str
    assessment: dict
    screened_at: datetime | None = None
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


async def _latest_screening(db: AsyncSession, campaign_id: UUID) -> dict | None:
    result = await db.execute(
        select(ScreeningRunDB)
        .where(ScreeningRunDB.campaign_id == campaign_id)
        .order_by(ScreeningRunDB.created_at.desc())
        .limit(1)
    )
    run = result.scalar_one_or_none()
    return run.result if run else None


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
        campaign_started_at=body.campaign_started_at,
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
    response = Campaign.model_validate(campaign, from_attributes=True)
    response.latest_screening = await _latest_screening(db, campaign_id)
    return ok(response)


@router.patch("/{campaign_id}", response_model=Envelope[Campaign])
async def update_campaign(
    campaign_id: UUID,
    body: UpdateCampaignRequest,
    api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[Campaign]:
    campaign = await _campaign_for_owner(db, campaign_id, api_key.owner_wallet)
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="At least one campaign field is required.")
    for field, value in changes.items():
        setattr(campaign, field, value)
    campaign.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(campaign)
    response = Campaign.model_validate(campaign, from_attributes=True)
    response.latest_screening = await _latest_screening(db, campaign_id)
    return ok(response)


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
    if added_addresses:
        statement = (
            pg_insert(CampaignWalletDB)
            .values(
                [
                    {
                        "campaign_id": campaign_id,
                        "address": address,
                        "screening_status": "not_assessed",
                        "assessment": {
                            "address": address,
                            "riskLevel": "unknown",
                            "assessmentType": "not_assessed",
                            "attestation": None,
                            "riskScore": None,
                            "factors": [],
                            "confidence": 0,
                            "dataCoverage": 0,
                            "limitations": ["Solana activity has not been screened."],
                        },
                    }
                    for address in added_addresses
                ]
            )
            .on_conflict_do_nothing(constraint="uq_campaign_wallet_address")
        )
        await db.execute(statement)
    await db.commit()
    total_result = await db.execute(
        select(func.count())
        .select_from(CampaignWalletDB)
        .where(CampaignWalletDB.campaign_id == campaign_id)
    )
    total_wallets = total_result.scalar_one()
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
    result = await db.execute(
        select(CampaignWalletDB)
        .where(CampaignWalletDB.campaign_id == campaign_id)
        .order_by(CampaignWalletDB.address)
    )
    wallets = list(result.scalars())
    if not wallets:
        raise HTTPException(status_code=409, detail="Add wallets before screening this campaign.")

    try:
        screening = await screen_wallets(
            ScreenRequest(
                wallets=[wallet.address for wallet in wallets],
                thresholds=SignalThresholds(campaign_started_at=campaign.campaign_started_at),
            ),
            _api_key=api_key,
            db=db,
        )
    except ServiceUnavailableError:
        screened_at = datetime.now(UTC)
        unknown_assessment = {
            "address": None,
            "riskLevel": "unknown",
            "assessmentType": "transaction_analysis",
            "riskScore": None,
            "factors": [],
            "confidence": 0,
            "dataCoverage": 0,
            "limitations": [
                "No configured evidence source returned usable screening data.",
                "Unknown is not a legitimacy or fraud determination.",
            ],
        }
        assessments = []
        for wallet in wallets:
            assessment = {**unknown_assessment, "address": wallet.address}
            wallet.screening_status = "unknown"
            wallet.assessment = assessment
            wallet.screened_at = screened_at
            assessments.append(assessment)
        unavailable_result = {
            "assessmentMode": "unavailable",
            "screenedAt": screened_at.isoformat(),
            "sources": {
                "transactions": (
                    "unavailable" if get_settings().solana_endpoint else "not_configured"
                ),
                "attestations": (
                    "unavailable"
                    if attestations_configured(get_settings())
                    else "not_configured"
                ),
            },
            "clusters": [],
            "assessments": assessments,
            "limitations": ["The configured Solana data sources were unavailable."],
        }
        campaign.screening_status = "unavailable"
        campaign.updated_at = screened_at
        db.add(
            ScreeningRunDB(
                campaign_id=campaign_id,
                status="unavailable",
                result=unavailable_result,
            )
        )
        await db.commit()
        raise

    screened_at = screening.data.screened_at
    result_data = screening.data.model_dump(mode="json", by_alias=True)
    assessments_by_address = {item.address: item for item in screening.data.assessments}
    for wallet in wallets:
        assessment = assessments_by_address[wallet.address]
        wallet.screening_status = assessment.risk_level
        wallet.assessment = assessment.model_dump(mode="json", by_alias=True)
        wallet.screened_at = screened_at
    campaign.screening_status = screening.data.assessment_mode
    campaign.updated_at = datetime.now(UTC)
    db.add(
        ScreeningRunDB(
            campaign_id=campaign_id,
            status=screening.data.assessment_mode,
            result=result_data,
        )
    )
    await db.commit()
    await db.refresh(campaign)
    response = Campaign.model_validate(campaign, from_attributes=True)
    response.latest_screening = result_data
    logger.info("campaign_screening_completed", campaign_id=str(campaign_id))
    return ok(response)


@router.patch(
    "/{campaign_id}/wallets/{wallet_id}/review",
    response_model=Envelope[CampaignWallet],
)
async def review_campaign_wallet(
    campaign_id: UUID,
    wallet_id: UUID,
    body: ReviewDecisionRequest,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[CampaignWallet]:
    await _campaign_for_owner(db, campaign_id, principal.wallet_address)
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
        "reviewer": principal.wallet_address,
        "rationale": body.rationale,
        "recorded_at": datetime.now(UTC).isoformat(),
    }
    db.add(
        CampaignWalletReviewDB(
            campaign_wallet_id=wallet_id,
            decision=body.decision,
            reviewer_wallet=principal.wallet_address,
            rationale=body.rationale,
        )
    )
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
    wallet_ids = [wallet.id for wallet in wallets]
    screening_result = await db.execute(
        select(ScreeningRunDB)
        .where(ScreeningRunDB.campaign_id == campaign_id)
        .order_by(ScreeningRunDB.created_at.desc())
    )
    screening_runs = screening_result.scalars().all()
    review_result = (
        await db.execute(
            select(CampaignWalletReviewDB)
            .where(CampaignWalletReviewDB.campaign_wallet_id.in_(wallet_ids))
            .order_by(CampaignWalletReviewDB.reviewed_at)
        )
        if wallet_ids
        else None
    )
    reviews_by_wallet: dict[UUID, list[dict]] = {}
    if review_result is not None:
        for review in review_result.scalars():
            reviews_by_wallet.setdefault(review.campaign_wallet_id, []).append(
                {
                    "decision": review.decision,
                    "reviewerWallet": review.reviewer_wallet,
                    "rationale": review.rationale,
                    "reviewedAt": review.reviewed_at.isoformat(),
                }
            )
    campaign_response = Campaign.model_validate(campaign, from_attributes=True)
    if screening_runs:
        campaign_response.latest_screening = screening_runs[0].result
    return ok(
        {
            "campaign": campaign_response,
            "wallets": wallets,
            "screeningRuns": [
                {
                    "id": run.id,
                    "status": run.status,
                    "result": run.result,
                    "createdAt": run.created_at,
                }
                for run in screening_runs
            ],
            "reviewHistory": reviews_by_wallet,
            "assessmentNotice": (
                "Unknown or unassessed wallets are not deemed legitimate or fraudulent."
            ),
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
        [
            "address",
            "screening_status",
            "assessment_status",
            "review_decision",
            "limitation",
            "risk_score",
            "funding_status",
        ]
    )
    for wallet in result.scalars():
        assessment = wallet.assessment or {}
        limitations = assessment.get("limitations", [])
        values = [
            wallet.address,
            wallet.screening_status,
            assessment.get("riskLevel", assessment.get("status", "unknown")),
            (wallet.review_decision or {}).get("decision", ""),
            "; ".join(limitations) if limitations else "",
            assessment.get("riskScore"),
            assessment.get("fundingStatus"),
        ]
        writer.writerow([_safe_csv_value(value) for value in values])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="campaign-{campaign_id}.csv"'},
    )
