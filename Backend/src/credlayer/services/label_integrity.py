"""Defensive label handling for wallet model datasets."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from enum import StrEnum

from credlayer.services.sybil import is_solana_wallet_address


class LabelState(StrEnum):
    UNKNOWN = "unknown"
    SUSPICIOUS = "suspicious"
    LEGITIMATE = "legitimate"
    CONFLICTING = "conflicting"


@dataclass(frozen=True)
class WalletLabel:
    address: str
    state: LabelState
    source: str
    evidence_uri: str | None = None
    reviewed_at: str | None = None
    account_type: str = "wallet"


def validate_dataset_labels(labels: Iterable[WalletLabel]) -> tuple[list[WalletLabel], list[dict]]:
    """Return only documented wallet labels and explicit data-quality rejections."""
    accepted: list[WalletLabel] = []
    rejected: list[dict] = []
    for label in labels:
        if label.account_type != "wallet":
            rejected.append({"address": label.address, "reason": "not_a_wallet_account"})
        elif not is_solana_wallet_address(label.address):
            rejected.append({"address": label.address, "reason": "invalid_solana_wallet_address"})
        elif not label.source.strip():
            rejected.append({"address": label.address, "reason": "missing_label_source"})
        elif label.state in {LabelState.CONFLICTING, LabelState.UNKNOWN}:
            rejected.append({"address": label.address, "reason": f"label_{label.state.value}"})
        elif not label.evidence_uri or not label.reviewed_at:
            rejected.append({"address": label.address, "reason": "missing_documented_review"})
        else:
            accepted.append(label)
    return accepted, rejected
