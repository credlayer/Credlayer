from __future__ import annotations

from datetime import datetime
from math import isfinite
from typing import Literal, Protocol

from pydantic import Field

from credlayer.schemas.common import CamelModel


class Transfer(CamelModel):
    source: str
    destination: str
    amount: int = Field(ge=0)
    signature: str
    block_time: datetime | None = None


class WalletTransaction(CamelModel):
    signature: str
    block_index: int | None = None
    block_time: datetime | None = None
    program_ids: list[str] = Field(default_factory=list)
    amounts: list[int] = Field(default_factory=list)
    transfers: list[Transfer] = Field(default_factory=list)


class WalletSignals(CamelModel):
    """Provider-neutral, normalized wallet observations consumed by rules."""

    address: str
    transactions: list[WalletTransaction] = Field(default_factory=list)
    observed_history_count: int | None = Field(default=None, ge=0)
    first_seen_at: datetime | None = None
    fetched_at: datetime
    requested_history: int
    history_complete: bool = False
    limitations: list[str] = Field(default_factory=list)
    funding_status: (
        Literal[
            "known_service",
            "funded_by_known_service",
            "resolved",
            "unresolved",
        ]
        | None
    ) = None
    funding_reason: Literal["history_cap", "not_found", "rpc_error", "unsupported"] | None = None
    funding_path: list[str] = Field(default_factory=list)
    funding_source: str | None = None
    funding_transfer_signature: str | None = None
    funding_amount_lamports: int | None = Field(default=None, ge=0)
    funding_first_seen_at: datetime | None = None
    not_user_wallet: bool = False


class WalletSignalProvider(Protocol):
    async def fetch(self, address: str) -> WalletSignals: ...


class EvidenceFactor(CamelModel):
    name: str
    description: str
    weight: float = Field(ge=0)
    evidence: list[str] = Field(default_factory=list)


class AttestationEvidence(CamelModel):
    """Verified on-chain SAS attestation evidence, kept separate from transaction signals.

    `status` is the relayer's verification outcome (verified, not_found, expired,
    invalid_issuer, invalid_schema, ...) or `unavailable` when the lookup itself failed.
    Only `verified` carries trust data; every other status is non-evidence, never a risk signal.
    """

    source: str = "sas_attestation"
    status: str
    verified: bool = False
    trust_score: int | None = None
    risk_level: str | None = None
    issuer: str | None = None
    expires_at: datetime | None = None
    attestation_pda: str | None = None
    network: str | None = None
    is_test_data: bool = False


class WalletAssessment(CamelModel):
    address: str
    risk_level: str
    # "transaction_analysis" (cohort signals computed) or "attestation_only" (partial).
    assessment_type: str = "transaction_analysis"
    attestation: AttestationEvidence | None = None
    risk_score: float | None = None
    factors: list[EvidenceFactor] = Field(default_factory=list)
    confidence: float = Field(ge=0, le=1)
    data_coverage: float = Field(ge=0, le=1)
    limitations: list[str] = Field(default_factory=list)
    funding_status: Literal[
        "known_service", "funded_by_known_service", "resolved", "unresolved"
    ] = "unresolved"
    funding_reason: Literal["history_cap", "not_found", "rpc_error", "unsupported"] | None = None
    funding_source: str | None = None
    funding_path: list[str] = Field(default_factory=list)
    not_user_wallet: bool = False


class ScreeningCluster(CamelModel):
    members: list[str]
    shared_signals: list[EvidenceFactor]
    evidence: list[str] = Field(default_factory=list)


class SignalThresholds(CamelModel):
    funding_window_seconds: int = Field(default=3600, ge=1, le=604800)
    min_funding_lamports: int = Field(default=1_000_000, ge=0)
    sync_window_seconds: int = Field(default=30, ge=1, le=3600)
    sync_wallet_count: int = Field(default=3, ge=2, le=100)
    repeated_behavior_min: int = Field(default=3, ge=2, le=100)
    fan_threshold: int = Field(default=3, ge=2, le=100)
    low_history_transactions: int = Field(default=5, ge=0, le=1000)
    freshness_window_seconds: int = Field(default=86400, ge=1, le=2592000)
    campaign_started_at: datetime | None = None
    medium_risk_threshold: float = Field(default=30, ge=0, le=100)
    high_risk_threshold: float = Field(default=60, ge=0, le=100)
    weights: dict[str, float] = Field(
        default_factory=lambda: {
            "shared_funding_source": 25,
            "synchronized_activity": 20,
            "fresh_wallet": 10,
            "repeated_identical_behavior": 15,
            "fan_in_out": 20,
            "very_little_history": 10,
        }
    )

    def validate_weights(self) -> None:
        allowed = {
            "shared_funding_source",
            "synchronized_activity",
            "fresh_wallet",
            "repeated_identical_behavior",
            "fan_in_out",
            "very_little_history",
        }
        if set(self.weights) - allowed or any(
            not isfinite(value) or value < 0 or value > 100 for value in self.weights.values()
        ):
            raise ValueError("Weights must use supported signal names and be within 0..100.")
        if self.medium_risk_threshold >= self.high_risk_threshold:
            raise ValueError("High-risk threshold must be greater than the medium-risk threshold.")
