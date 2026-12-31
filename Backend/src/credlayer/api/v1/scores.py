from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID, uuid4

import structlog
from fastapi import APIRouter, Depends, HTTPException, status # type: ignore
from pydantic import Field
from sqlalchemy.ext.asyncio import AsyncSession # type: ignore

from credlayer.api.auth import require_api_key
from credlayer.api.deps import get_db_session
from credlayer.api.envelope import Envelope, ok
from credlayer.api.v1.api_keys import ApiKeyDB
from credlayer.api.v1.screening_runs import WalletScreeningRunDB
from credlayer.cache.redis import get_redis
from credlayer.core.config import get_settings
from credlayer.core.errors import ServiceUnavailableError
from credlayer.schemas.common import CamelModel
from credlayer.sybil.address import is_solana_address
from credlayer.sybil.attestations import (
    RISK_MAP,
    RelayerAttestationClient,
    attestations_configured,
    fetch_attestations,
)
from credlayer.sybil.models import (
    AttestationEvidence,
    ScreeningCluster,
    SignalThresholds,
    WalletAssessment,
    WalletSignals,
)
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
    unknown_risk: int = 0
    unresolved_wallets: int = 0


class ScreenSources(CamelModel):
    """Availability of each evidence source for this request."""

    transactions: str  # ok | partial | unavailable | not_configured
    attestations: str  # ok | partial | unavailable | not_configured


class ScreenResponse(CamelModel):
    # "complete": transaction cohort analysis ran with transaction data for all wallets.
    # "partial": cohort analysis ran, but some wallets had unavailable transaction data.
    # "partial_attestation_only": transaction data was unavailable for the whole cohort.
    assessment_mode: str = "complete"
    run_id: UUID | None = None
    screened_at: datetime
    sources: ScreenSources | None = None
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
    _api_key: Annotated[ApiKeyDB, Depends(require_api_key)],
    db: Annotated[AsyncSession, Depends(get_db_session)],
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
    tx_configured = bool(settings.solana_endpoint)
    att_configured = attestations_configured(settings)
    if not settings.database_url or not (tx_configured or att_configured):
        raise ServiceUnavailableError("Screening is not configured.")

    async def load_transactions():
        if not tx_configured:
            return None
        try:
            try:
                cache = get_redis() if settings.redis_url else None
            except RuntimeError:
                cache = None
            provider = SolanaWalletSignalProvider(settings, cache=cache)
            try:
                fetched = await asyncio.gather(
                    *(provider.fetch(address) for address in wallets), return_exceptions=True
                )
                results = []
                successful_fetches = 0
                for address, result in zip(wallets, fetched, strict=True):
                    if isinstance(result, ProviderUnavailable):
                        logger.warning(
                            "screen_wallet_provider_failure",
                            wallet=address,
                            reason=result.reason,
                            rpc_method=result.method,
                            upstream_status=result.status,
                        )
                        results.append(
                            WalletSignals(
                                address=address,
                                fetched_at=datetime.now(UTC),
                                requested_history=settings.solana_history_limit,
                                history_complete=False,
                                funding_status="unresolved",
                                funding_reason="rpc_error",
                                limitations=[
                                    "Transaction data was unavailable for this wallet because "
                                    "the configured RPC source failed."
                                ],
                            )
                        )
                        continue
                    if isinstance(result, BaseException):
                        raise result
                    results.append(result)
                    successful_fetches += 1
                if successful_fetches == 0:
                    return None
                return results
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
            return None

    async def load_attestations() -> dict[str, AttestationEvidence] | None:
        if not att_configured:
            return None
        client = RelayerAttestationClient(settings)
        try:
            return await fetch_attestations(client, wallets)
        finally:
            await client.close()

    normalized, attestations = await asyncio.gather(load_transactions(), load_attestations())
    att_state = (
        "not_configured"
        if attestations is None
        else "unavailable"
        if all(a.status == "unavailable" for a in attestations.values())
        else "partial"
        if any(a.status == "unavailable" for a in attestations.values())
        else "ok"
    )
    sources = ScreenSources(
        transactions=(
            "not_configured"
            if not tx_configured
            else "unavailable"
            if normalized is None
            else "partial"
            if any(
                "Transaction data was unavailable for this wallet"
                in " ".join(wallet.limitations)
                for wallet in normalized
            )
            else "ok"
        ),
        attestations=att_state,
    )

    if normalized is not None:
        try:
            assessments, clusters = Scorer().score(normalized, body.thresholds)
        except ValueError as exc:
            raise HTTPException(
                status_code=400, detail="Signal thresholds or weights are invalid."
            ) from exc
        mode = "partial" if sources.transactions == "partial" else "complete"
        if attestations is not None:
            for item in assessments:
                item.attestation = attestations[item.address]
                if attestations[item.address].status == "unavailable":
                    item.limitations.append(
                        "SAS attestation lookup was unavailable; attestation evidence is missing."
                    )
    else:
        # Transaction data unavailable: only verified attestations can support a partial result.
        if not attestations or not any(a.verified for a in attestations.values()):
            raise ServiceUnavailableError(
                "The configured Solana data source is temporarily unavailable."
            )
        mode = "partial_attestation_only"
        clusters = []
        assessments = [_attestation_only_assessment(w, attestations[w]) for w in wallets]

    counts = {
        level: sum(1 for item in assessments if item.risk_level == level)
        for level in ("high", "medium", "low", "unknown")
    }
    response = ScreenResponse(
        assessment_mode=mode,
        screened_at=datetime.now(UTC),
        sources=sources,
        clusters=clusters,
        assessments=assessments,
        summary=ScreenSummary(
            wallets_screened=len(wallets),
            clusters_flagged=len(clusters),
            high_risk=counts["high"],
            medium_risk=counts["medium"],
            low_risk=counts["low"],
            unknown_risk=counts["unknown"],
            unresolved_wallets=sum(
                1 for item in assessments if item.funding_status == "unresolved"
            ),
        ),
    )
    run_id = uuid4()
    response.run_id = run_id
    db.add(
        WalletScreeningRunDB(
            id=run_id,
            owner_wallet=_api_key.owner_wallet,
            request=body.model_dump(mode="json", by_alias=True),
            result=response.model_dump(mode="json", by_alias=True),
        )
    )
    await db.commit()
    return ok(response)


def _attestation_only_assessment(address: str, evidence: AttestationEvidence) -> WalletAssessment:
    """Partial assessment built only from a verified SAS attestation.

    No transaction signals are produced, so score, coverage and confidence stay empty.
    A wallet without a verified attestation is "unknown", never "high".
    """
    limitations = [
        "Partial assessment: transaction data was unavailable, so no cohort analysis "
        "(shared funding, synchronized behaviour) was performed."
    ]
    if evidence.verified and evidence.risk_level:
        level = RISK_MAP[evidence.risk_level]
    else:
        level = "unknown"
        limitations.append(
            {
                "not_found": (
                    "No SAS attestation exists for this wallet; "
                    "absence is not a risk signal."
                ),
                "unavailable": "SAS attestation lookup was unavailable for this wallet.",
            }.get(
                evidence.status,
                f"SAS attestation was not accepted ({evidence.status}); "
                "it is not used as evidence.",
            )
        )
    return WalletAssessment(
        address=address,
        risk_level=level,
        assessment_type="attestation_only",
        attestation=evidence,
        risk_score=None,
        confidence=0,
        data_coverage=0,
        limitations=limitations,
    )
