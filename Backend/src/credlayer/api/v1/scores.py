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
from credlayer.sybil.assessment import InsufficientEvidence, assemble
from credlayer.sybil.models import ScreeningCluster, SignalThresholds, WalletAssessment
from credlayer.sybil.sas import SasAttestationProvider, load_policy
from credlayer.sybil.solana import ProviderUnavailable, SolanaWalletSignalProvider

logger = structlog.get_logger(__name__)

async def _no_rpc(method, params):
    raise RuntimeError("RPC unavailable")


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
    partial_assessments: int = 0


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
        sas_policy = load_policy(settings.sas_trust_policy)
    except ValueError:
        logger.error("sas_policy_invalid")
        raise ServiceUnavailableError("Screening is not configured.") from None

    try:
        cache = get_redis() if settings.redis_url else None
    except RuntimeError:
        cache = None
    provider = SolanaWalletSignalProvider(settings, cache=cache)
    sas_rpc_provider = provider
    if sas_policy is not None and settings.sas_rpc_url:
        sas_rpc_provider = SolanaWalletSignalProvider(
            settings.model_copy(update={"solana_rpc_url": settings.sas_rpc_url}), cache=None
        )
    rpc = getattr(sas_rpc_provider, "rpc", None)
    sas = SasAttestationProvider(
        sas_policy,
        rpc if rpc is not None else _no_rpc,
        cache_ttl=settings.signal_cache_ttl_seconds,
    )
    try:
        tx_results, attestations = await asyncio.gather(
            asyncio.gather(*(provider.fetch(a) for a in wallets), return_exceptions=True),
            sas.fetch_many(wallets),
        )
    finally:
        for p in {id(provider): provider, id(sas_rpc_provider): sas_rpc_provider}.values():
            close = getattr(p, "close", None)
            if close is not None:
                await close()

    transactions: dict[str, object] = {}
    for address, result in zip(wallets, tx_results, strict=True):
        if isinstance(result, ProviderUnavailable):
            logger.error(
                "screen_provider_failure",
                wallet=address,
                reason=result.reason,
                rpc_method=result.method,
                upstream_status=result.status,
                detail=result.detail,
            )
            transactions[address] = None
        elif isinstance(result, BaseException):
            raise result
        else:
            transactions[address] = result

    try:
        assessments, clusters = assemble(wallets, transactions, attestations, body.thresholds)
    except InsufficientEvidence as exc:
        # Neither transactions nor verified attestations: never classify silently.
        logger.error("screen_insufficient_evidence", wallets=len(exc.wallets))
        raise ServiceUnavailableError(
            "The configured Solana data source is temporarily unavailable."
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail="Signal thresholds or weights are invalid."
        ) from exc
    counts = {
        level: sum(1 for item in assessments if item.risk_level == level)
        for level in ("high", "medium", "low")
    }
    partial = sum(1 for item in assessments if item.assessment_status == "partial")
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
                partial_assessments=partial,
            ),
        )
    )
