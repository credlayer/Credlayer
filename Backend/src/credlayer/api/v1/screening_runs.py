"""Owner-scoped history for wallet cohort screening runs."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import Column, DateTime, Index, String, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.ext.asyncio import AsyncSession

from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.api.session_auth import ConsolePrincipal, require_console_session
from credlayer.db.base import Base
from credlayer.schemas.common import CamelModel

router = APIRouter(prefix="/developer/screening-runs", tags=["screening-history"])


class WalletScreeningRunDB(Base):
    __tablename__ = "wallet_screening_runs"
    __table_args__ = (
        Index("ix_wallet_screening_runs_owner_created", "owner_wallet", "created_at", "id"),
    )

    id = Column(PGUUID, primary_key=True, server_default="gen_random_uuid()")
    owner_wallet = Column(String(44), nullable=False, index=True)
    request = Column(JSONB, nullable=False)
    result = Column(JSONB, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default="now()")


class WalletScreeningRun(CamelModel):
    id: UUID
    owner_wallet: str
    request: dict
    response: dict
    ran_at: datetime


class WalletScreeningRunPage(CamelModel):
    items: list[WalletScreeningRun]
    offset: int
    limit: int
    total: int
    has_more: bool


@router.get("", response_model=Envelope[WalletScreeningRunPage])
async def list_screening_runs(
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
) -> Envelope[WalletScreeningRunPage]:
    total = await db.scalar(
        select(func.count())
        .select_from(WalletScreeningRunDB)
        .where(WalletScreeningRunDB.owner_wallet == principal.wallet_address)
    )
    result = await db.execute(
        select(WalletScreeningRunDB)
        .where(WalletScreeningRunDB.owner_wallet == principal.wallet_address)
        .order_by(WalletScreeningRunDB.created_at.desc(), WalletScreeningRunDB.id.desc())
        .offset(offset)
        .limit(limit)
    )
    runs = result.scalars().all()
    return ok(
        WalletScreeningRunPage(
            items=[
                WalletScreeningRun(
                    id=run.id,
                    owner_wallet=run.owner_wallet,
                    request=run.request,
                    response=run.result,
                    ran_at=run.created_at,
                )
                for run in runs
            ],
            offset=offset,
            limit=limit,
            total=total or 0,
            has_more=offset + len(runs) < (total or 0),
        )
    )


@router.get("/{run_id}", response_model=Envelope[WalletScreeningRun])
async def get_screening_run(
    run_id: UUID,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[WalletScreeningRun]:
    run = await _owned_run(db, run_id, principal.wallet_address)
    return ok(
        WalletScreeningRun(
            id=run.id,
            owner_wallet=run.owner_wallet,
            request=run.request,
            response=run.result,
            ran_at=run.created_at,
        )
    )


@router.delete("/{run_id}", response_model=Envelope[dict[str, bool]])
async def delete_screening_run(
    run_id: UUID,
    principal: Annotated[ConsolePrincipal, Depends(require_console_session)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
) -> Envelope[dict[str, bool]]:
    run = await _owned_run(db, run_id, principal.wallet_address)
    await db.delete(run)
    await db.commit()
    return ok({"deleted": True})


async def _owned_run(
    db: AsyncSession, run_id: UUID, owner_wallet: str
) -> WalletScreeningRunDB:
    result = await db.execute(
        select(WalletScreeningRunDB).where(
            WalletScreeningRunDB.id == run_id,
            WalletScreeningRunDB.owner_wallet == owner_wallet,
        )
    )
    run = result.scalar_one_or_none()
    if run is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Screening run not found.",
        )
    return run
