from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Literal

from credlayer.services.sybil import BASE58_ALPHABET
from credlayer.sybil.models import WalletTransaction

STREAMFLOW_PROGRAM_ID = "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m"
SIGNATURE_PAGE_SIZE = 100
LABEL_FILE = Path(__file__).with_name("funding_labels.v1.json")

FundingStatus = Literal["known_service", "funded_by_known_service", "resolved", "unresolved"]
FundingReason = Literal["history_cap", "not_found", "rpc_error", "unsupported"]


@dataclass(frozen=True)
class ServiceLabel:
    name: str
    source_url: str
    checked_date: str
    category: str = "exchange"


@dataclass(frozen=True)
class FundingHistory:
    transactions: list[WalletTransaction]
    complete: bool
    reason: FundingReason | None = None


@dataclass(frozen=True)
class FundingResolution:
    status: FundingStatus
    reason: FundingReason | None = None
    source: str | None = None
    transfer_signature: str | None = None
    amount_lamports: int | None = None
    path: tuple[str, ...] = ()
    first_seen_at: datetime | None = None
    not_user_wallet: bool = False


def load_service_labels(path: Path = LABEL_FILE) -> tuple[str, dict[str, ServiceLabel]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    labels = {
        entry["address"]: ServiceLabel(
            name=entry["name"],
            source_url=entry["source_url"],
            checked_date=entry["checked_date"],
            category=entry["category"],
        )
        for entry in data["services"]
        if entry.get("address") and not entry["address"].startswith("SAMPLE_")
    }
    return data["version"], labels


def _decode_base58(address: str) -> bytes | None:
    if not address or any(char not in BASE58_ALPHABET for char in address):
        return None
    value = 0
    for char in address:
        value = value * 58 + BASE58_ALPHABET.index(char)
    encoded = value.to_bytes((value.bit_length() + 7) // 8, "big") if value else b""
    leading_zeroes = len(address) - len(address.lstrip("1"))
    decoded = bytes(leading_zeroes) + encoded
    return decoded if len(decoded) == 32 else None


def is_ed25519_point(encoded: bytes) -> bool:
    """Return whether a compressed Edwards25519 point can be decompressed."""
    if len(encoded) != 32:
        return False
    p = 2**255 - 19
    compressed = int.from_bytes(encoded, "little")
    sign = compressed >> 255
    y = compressed & ((1 << 255) - 1)
    if y >= p:
        return False
    d = (-121665 * pow(121666, p - 2, p)) % p
    denominator = (d * y * y + 1) % p
    if denominator == 0:
        return False
    x_squared = ((y * y - 1) * pow(denominator, p - 2, p)) % p
    x = pow(x_squared, (p + 3) // 8, p)
    if (x * x - x_squared) % p != 0:
        x = (x * pow(2, (p - 1) // 4, p)) % p
    if (x * x - x_squared) % p != 0:
        return False
    return not (x == 0 and sign == 1)


def is_ed25519_address(address: str) -> bool:
    encoded = _decode_base58(address)
    return encoded is not None and is_ed25519_point(encoded)


def first_incoming_transfer(
    address: str, transactions: list[WalletTransaction]
) -> tuple[str, datetime | None, int, str] | None:
    ordered = sorted(
        transactions,
        key=lambda tx: (
            tx.block_index is None,
            tx.block_index if tx.block_index is not None else (
                tx.block_time.timestamp() if tx.block_time else float("inf")
            ),
            tx.signature,
        ),
    )
    for transaction in ordered:
        if STREAMFLOW_PROGRAM_ID in transaction.program_ids:
            continue
        transfer = next(
            (
                transfer
                for transfer in transaction.transfers
                if transfer.destination == address and transfer.amount > 0
            ),
            None,
        )
        if transfer:
            return (
                transfer.source,
                transfer.block_time or transaction.block_time,
                transfer.amount,
                transfer.signature,
            )
    return None


class FundingResolver:
    def __init__(
        self,
        labels: dict[str, ServiceLabel] | None = None,
        *,
        max_hops: int = 2,
    ) -> None:
        self.labels = load_service_labels()[1] if labels is None else labels
        self.max_hops = max_hops

    async def resolve(
        self,
        address: str,
        history_loader: Callable[[str], Awaitable[FundingHistory]],
    ) -> FundingResolution:
        if address in self.labels:
            return FundingResolution(status="known_service")
        if not is_ed25519_address(address):
            return FundingResolution(
                status="unresolved", reason="unsupported", not_user_wallet=True
            )
        try:
            history = await history_loader(address)
        except Exception:
            return FundingResolution(status="unresolved", reason="rpc_error")
        if not history.complete:
            return FundingResolution(
                status="unresolved", reason=history.reason or "rpc_error"
            )
        first = first_incoming_transfer(address, history.transactions)
        if first is None:
            return FundingResolution(status="unresolved", reason="not_found")

        source, first_seen_at, amount, signature = first
        if source in self.labels:
            return FundingResolution(
                status="funded_by_known_service",
                source=source,
                transfer_signature=signature,
                amount_lamports=amount,
                path=(address, source),
                first_seen_at=first_seen_at,
            )
        path = [address, source]
        current = source
        for _ in range(self.max_hops - 1):
            if current in self.labels or not is_ed25519_address(current):
                break
            try:
                upstream = await history_loader(current)
            except Exception:
                break
            if not upstream.complete:
                break
            ancestor = first_incoming_transfer(current, upstream.transactions)
            if ancestor is None or ancestor[0] in self.labels:
                break
            path.append(ancestor[0])
            current = ancestor[0]
        return FundingResolution(
            status="resolved",
            source=source,
            amount_lamports=amount,
            path=tuple(path),
            first_seen_at=first_seen_at,
        )
