"""Combine transaction-derived scoring with attestation-derived evidence.

The rule-based Scorer is unchanged and sees only transaction signals. This
module adds verified attestation evidence next to it, never inside it, and
labels any assessment built from incomplete data as partial.
"""

from __future__ import annotations

from credlayer.sybil.models import (
    EvidenceFactor,
    ScreeningCluster,
    SignalThresholds,
    WalletAssessment,
    WalletSignals,
)
from credlayer.sybil.sas import AttestationEvidence, AttestationSignals
from credlayer.sybil.scorer import Scorer


class InsufficientEvidence(Exception):
    """A wallet has neither transaction data nor verified attestations."""

    def __init__(self, wallets: list[str]) -> None:
        super().__init__("No usable evidence for some wallets")
        self.wallets = wallets


def _level(score: float, t: SignalThresholds) -> str:
    return (
        "high"
        if score >= t.high_risk_threshold
        else "medium"
        if score >= t.medium_risk_threshold
        else "low"
    )


def attestation_factors(
    signals: AttestationSignals | None, t: SignalThresholds
) -> tuple[list[EvidenceFactor], float]:
    """Factors from VERIFIED attestations only, and the net score adjustment.

    Verified claim met: mitigating. Verified uniqueness claim explicitly false:
    adverse. Other unmet claims are informational (weight 0): they are not
    proof of Sybil activity.
    """
    factors: list[EvidenceFactor] = []
    if signals is None:
        return factors, 0.0
    adjustment = 0.0
    for ev in signals.verified:
        weight = t.attestation_weights.get(ev.claim, 0.0)
        if ev.claim_met:
            effect, applied = "mitigating", weight
            adjustment -= weight
            text = (
                f"Trusted issuer {ev.issuer} attests {ev.claim} "
                f"({ev.schema_name or ev.schema_address})."
            )
        elif ev.claim == "uniqueness":
            effect, applied = "adverse", weight
            adjustment += weight
            text = f"Trusted issuer {ev.issuer} attests this wallet is NOT unique."
        else:
            effect, applied = "informational", 0.0
            text = f"Trusted issuer {ev.issuer} attestation did not meet the {ev.claim} criteria."
        factors.append(
            EvidenceFactor(
                name=f"attestation_{ev.claim}",
                description=text,
                weight=applied,
                effect=effect,
                source="attestation",
                evidence=[
                    f"attestation={ev.attestation_address}",
                    f"credential={ev.credential}",
                    f"signer={ev.signer}",
                    f"observed_at={ev.observed_at.isoformat()}",
                    *([f"expires_at={ev.expires_at.isoformat()}"] if ev.expires_at else []),
                    *([f"slot={ev.slot}"] if ev.slot is not None else []),
                ],
            )
        )
    cap = t.attestation_adjustment_cap
    return factors, max(-cap, min(cap, adjustment))


def assemble(
    addresses: list[str],
    transactions: dict[str, WalletSignals | None],
    attestations: dict[str, AttestationSignals],
    thresholds: SignalThresholds,
) -> tuple[list[WalletAssessment], list[ScreeningCluster]]:
    available = [transactions[a] for a in addresses if transactions.get(a) is not None]
    scored, clusters = Scorer().score(available, thresholds) if available else ([], [])
    by_address = {a.address: a for a in scored}

    unusable = [
        a
        for a in addresses
        if transactions.get(a) is None and not (attestations.get(a) and attestations[a].verified)
    ]
    if unusable:
        raise InsufficientEvidence(unusable)

    out: list[WalletAssessment] = []
    for address in addresses:
        att = attestations.get(address)
        att_status = att.status if att else "not_configured"
        factors, adjustment = attestation_factors(att, thresholds)
        evidence: list[AttestationEvidence] = list(att.evidence) if att else []
        att_limits = list(att.limitations) if att else []
        base = by_address.get(address)
        if base is not None:
            tx_score = base.risk_score
            missing = ["attestations"] if att_status == "unavailable" else []
            final = (
                round(max(0.0, min(100.0, tx_score + adjustment)), 2)
                if tx_score is not None
                else None
            )
            limitations = list(base.limitations)
            if missing:
                limitations.append(
                    "Attestation data was unavailable; this assessment uses transaction data only."
                )
            elif att_status == "checked" and not att.verified:
                limitations.append(
                    "No verified attestations were found. This does not indicate Sybil activity."
                )
            out.append(
                base.model_copy(
                    update={
                        "risk_score": final,
                        "risk_level": _level(final, thresholds)
                        if final is not None
                        else base.risk_level,
                        "transaction_risk_score": tx_score,
                        "attestation_adjustment": adjustment,
                        "attestation_factors": factors,
                        "attestation_evidence": evidence,
                        "attestation_status": att_status,
                        "assessment_status": "partial" if missing else "complete",
                        "missing_sources": missing,
                        "limitations": list(dict.fromkeys(limitations)),
                    }
                )
            )
        else:
            # Transaction data unavailable: attestation-only, explicitly partial, no risk score.
            out.append(
                WalletAssessment(
                    address=address,
                    risk_level="undetermined",
                    risk_score=None,
                    factors=[],
                    confidence=0.0,
                    data_coverage=0.0,
                    limitations=[
                        "Transaction history was unavailable, so funding, synchronization and "
                        "history signals were not evaluated. No risk score was computed.",
                        *att_limits,
                    ],
                    assessment_status="partial",
                    missing_sources=["transactions"],
                    attestation_status=att_status,
                    attestation_factors=factors,
                    attestation_evidence=evidence,
                    attestation_adjustment=adjustment,
                )
            )
    return out, clusters
