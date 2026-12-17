from __future__ import annotations

import asyncio

import structlog
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import Field

from credlayer.api.auth import require_screening_api_key
from credlayer.api.envelope import Envelope, ok
from credlayer.cache.redis import get_redis
from credlayer.core.config import get_settings
from credlayer.core.errors import ServiceUnavailableError
from credlayer.schemas.common import CamelModel
from credlayer.sybil.address import is_solana_address
from credlayer.sybil.models import ScreeningCluster, SignalThresholds, WalletAssessment
from credlayer.sybil.scorer import Scorer
from credlayer.sybil.solana import ProviderUnavailable, SolanaWalletSignalProvider

logger = structlog.get_logger(__name__)
router = APIRouter(tags=["sybil-screening"])
MAX_WALLETS_PER_REQUEST = 100


class ScreenRequest(CamelModel):
    wallets: list[str] = Field(min_length=1, max_length=MAX_WALLETS_PER_REQUEST)
    thresholds: SignalThresholds = Field(default_factory=SignalThresholds)


class ScreenSummary(CamelModel):
    wallets_screened: int
    clusters_flagged: int
    high_risk: int
    medium_risk: int
    low_risk: int


class ScreenResponse(CamelModel):
    clusters: list[ScreeningCluster]
    assessments: list[WalletAssessment]
    summary: ScreenSummary


@router.post(
    "/screen",
    response_model=Envelope[ScreenResponse],
    summary="Screen a wallet cohort for explainable Sybil signals",
    description=(
        "Advisory, rule-based Solana launchpad screening. The caller retains all decisions."
    ),
)
async def screen_wallets(
    body: ScreenRequest,
    _api_key=Depends(require_screening_api_key),
) -> Envelope[ScreenResponse]:
    wallets = list(dict.fromkeys(body.wallets))
    invalid = [address for address in wallets if not is_solana_address(address)]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more wallet addresses are invalid.",
        )
    try:
        body.thresholds.validate_weights()
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail="Signal thresholds or weights are invalid."
        ) from exc
    settings = get_settings()
    if not settings.database_url or not settings.solana_endpoint:
        raise ServiceUnavailableError("Screening is not configured.")

    try:
        try:
            cache = get_redis() if settings.redis_url else None
        except RuntimeError:
            cache = None
        provider = SolanaWalletSignalProvider(settings, cache=cache)
        try:
            results = await asyncio.gather(
                *(provider.fetch(address) for address in wallets), return_exceptions=True
            )
            failure = next(
                (result for result in results if isinstance(result, BaseException)), None
            )
            if failure is not None:
                raise failure
            normalized = results
        finally:
            close = getattr(provider, "close", None)
            if close is not None:
                await close()
    except ProviderUnavailable as exc:
        logger.error(
            "screen_provider_failure",
            reason=exc.reason,
            rpc_method=exc.method,
            upstream_status=exc.status,
            detail=exc.detail,
        )
        raise ServiceUnavailableError(
            "The configured Solana data source is temporarily unavailable."
        ) from exc

    try:
        assessments, clusters = Scorer().score(normalized, body.thresholds)
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail="Signal thresholds or weights are invalid."
        ) from exc
    counts = {
        level: sum(1 for item in assessments if item.risk_level == level)
        for level in ("high", "medium", "low")
    }
    return ok(
        ScreenResponse(
            clusters=clusters,
            assessments=assessments,
            summary=ScreenSummary(
                wallets_screened=len(wallets),
                clusters_flagged=len(clusters),
                high_risk=counts["high"],
                medium_risk=counts["medium"],
                low_risk=counts["low"],
            ),
        )
    )
