"""Deterministic, explainable Solana launchpad Sybil screening foundations."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def is_solana_wallet_address(address: str) -> bool:
    """Validate Solana public key shape without treating all valid base58 strings as wallets."""
    if not isinstance(address, str) or not 32 <= len(address) <= 44:
        return False
    if any(character not in BASE58_ALPHABET for character in address):
        return False
    value = 0
    for character in address:
        value = value * 58 + BASE58_ALPHABET.index(character)
    payload = value.to_bytes(max(1, (value.bit_length() + 7) // 8), "big")
    if value == 0:
        payload = b""
    leading_zeroes = len(address) - len(address.lstrip("1"))
    return len(payload) + leading_zeroes == 32


@dataclass(frozen=True)
class FundingEdge:
    source: str
    destination: str
    signature: str
    amount_lamports: int
    timestamp: datetime


@dataclass(frozen=True)
class RelationshipEvidence:
    left_wallet: str
    right_wallet: str
    signals: tuple[dict, ...]
    risk_assessment: str
    limitations: tuple[str, ...]


def detect_shared_funders(
    edges: Iterable[FundingEdge], minimum_shared_sources: int = 2
) -> list[RelationshipEvidence]:
    """Detect wallet pairs funded by multiple independent observed sources."""
    recipients: dict[str, dict[str, list[FundingEdge]]] = {}
    for edge in edges:
        if is_solana_wallet_address(edge.source) and is_solana_wallet_address(edge.destination):
            recipients.setdefault(edge.destination, {}).setdefault(edge.source, []).append(edge)

    evidence: list[RelationshipEvidence] = []
    wallets = sorted(recipients)
    for left_index, left in enumerate(wallets):
        for right in wallets[left_index + 1 :]:
            shared = sorted(set(recipients[left]) & set(recipients[right]))
            if len(shared) >= minimum_shared_sources:
                evidence.append(
                    RelationshipEvidence(
                        left_wallet=left,
                        right_wallet=right,
                        signals=tuple(
                            {
                                "kind": "shared_funding_source",
                                "source": source,
                                "observed": True,
                                "evidence": (
                                    f"Both wallets received transfers from funding source {source}; "
                                    "this does not prove common control."
                                ),
                            }
                            for source in shared
                        ),
                        risk_assessment=(
                            "Elevated coordination signal: repeated shared funding sources require human review."
                        ),
                        limitations=("Shared funding does not establish common ownership.",),
                    )
                )
    return evidence


def find_timing_clusters(
    activity: Iterable[tuple[str, datetime]],
    window_seconds: int = 300,
    minimum_wallets: int = 3,
) -> list[list[str]]:
    """Group wallets whose first observed participation timestamps fall in the same window."""
    by_time = sorted(activity, key=lambda item: item[1])
    clusters: list[list[str]] = []
    current: list[tuple[str, datetime]] = []

    def flush() -> None:
        if len(set(wallet for wallet, _ in current)) >= minimum_wallets:
            wallets = sorted(set(wallet for wallet, _ in current))
            clusters.append(wallets)

    for wallet, timestamp in by_time:
        if not current:
            current = [(wallet, timestamp)]
            continue
        if (timestamp - current[0][1]).total_seconds() <= window_seconds:
            current.append((wallet, timestamp))
        else:
            flush()
            current = [(wallet, timestamp)]
    flush()
    return clusters


def build_relationship_graph(
    evidence: Iterable[RelationshipEvidence],
) -> dict[str, list[str]]:
    graph: dict[str, set[str]] = {}
    for item in evidence:
        graph.setdefault(item.left_wallet, set()).add(item.right_wallet)
        graph.setdefault(item.right_wallet, set()).add(item.left_wallet)
    return {wallet: sorted(neighbors) for wallet, neighbors in graph.items()}


def connected_wallet_clusters(
    evidence: Iterable[RelationshipEvidence],
) -> list[list[str]]:
    graph = build_relationship_graph(evidence)
    visited: set[str] = set()
    clusters: list[list[str]] = []
    for wallet in sorted(graph):
        if wallet in visited:
            continue
        stack = [wallet]
        component: list[str] = []
        while stack:
            current = stack.pop()
            if current in visited:
                continue
            visited.add(current)
            component.append(current)
            stack.extend(graph.get(current, []))
        if len(component) >= 2:
            clusters.append(sorted(component))
    return sorted(clusters)


def derive_risk_assessment(
    wallet_count: int,
    independent_signal_count: int,
    data_coverage: float,
    *,
    unknown: bool = False,
) -> dict:
    """Separate observed facts, derived signals, unknowns, and human-review risk."""
    if unknown or data_coverage < 0.5:
        status: Literal["unknown", "review", "low"] = "unknown"
        level = "unknown"
    elif independent_signal_count >= 2 and wallet_count >= 3:
        status = "review"
        level = "high"
    elif independent_signal_count == 1:
        status = "review"
        level = "medium"
    else:
        status = "low"
        level = "low"
    return {
        "status": status,
        "cluster_risk_level": level,
        "observed_facts": {
            "wallet_count": wallet_count,
            "independent_signal_count": independent_signal_count,
        },
        "derived_signals": independent_signal_count,
        "risk_assessment": (
            "Human review required; no wallet has been automatically excluded."
            if status != "low"
            else "No high-confidence coordination pattern observed."
        ),
        "unknown": {
            "real_transaction_coverage": max(0.0, 1.0 - data_coverage),
            "ground_truth_review": True,
        },
        "data_coverage": data_coverage,
    }
