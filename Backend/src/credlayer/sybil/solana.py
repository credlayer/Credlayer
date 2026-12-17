from __future__ import annotations

import asyncio
import hashlib
import threading
import weakref
from datetime import UTC, datetime
from typing import Any

import httpx
from redis.asyncio import Redis

from credlayer.core.config import Settings
from credlayer.sybil.models import Transfer, WalletSignals, WalletTransaction


class ProviderUnavailable(Exception):
    pass


_semaphore_lock = threading.Lock()
_semaphores: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore] = (
    weakref.WeakKeyDictionary()
)


def _shared_semaphore(limit: int) -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    with _semaphore_lock:
        semaphore = _semaphores.get(loop)
        if semaphore is None:
            semaphore = asyncio.Semaphore(limit)
            _semaphores[loop] = semaphore
        return semaphore


class SolanaWalletSignalProvider:
    """Solana JSON-RPC adapter; only this module understands RPC response objects."""

    def __init__(self, settings: Settings, cache: Redis | None = None) -> None:
        self.endpoint = settings.solana_endpoint
        self.cache = cache
        self.history_limit = settings.solana_history_limit
        self.cache_ttl = settings.signal_cache_ttl_seconds
        self.timeout = settings.rpc_timeout_seconds
        self._semaphore = _shared_semaphore(settings.rpc_concurrency)
        self._client: httpx.AsyncClient | None = None
        self._client_lock = asyncio.Lock()

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            async with self._client_lock:
                if self._client is None:
                    self._client = httpx.AsyncClient(timeout=self.timeout)
        return self._client

    async def fetch(self, address: str) -> WalletSignals:
        cache_material = f"{self.endpoint or ''}:{address}".encode()
        cache_key = "sybil:wallet-signals:" + hashlib.sha256(cache_material).hexdigest()
        if self.cache is not None and self.cache_ttl > 0:
            try:
                cached = await self.cache.get(cache_key)
                if cached:
                    return WalletSignals.model_validate_json(cached)
            except Exception:
                pass

        signatures_result = await self._rpc(
            "getSignaturesForAddress", [address, {"limit": self.history_limit}]
        )
        signatures = signatures_result if isinstance(signatures_result, list) else []
        signature_ids = [
            info["signature"]
            for info in signatures
            if isinstance(info, dict) and isinstance(info.get("signature"), str)
        ]
        raw_transactions = await self._rpc_batch_transactions(signature_ids)
        if raw_transactions is None:
            raw_transactions = await asyncio.gather(
                *(
                    self._rpc(
                        "getTransaction",
                        [
                            signature,
                            {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 0},
                        ],
                    )
                    for signature in signature_ids
                )
            )
        transactions: list[WalletTransaction] = []
        for signature, raw in zip(signature_ids, raw_transactions, strict=True):
            if raw:
                normalized = self._normalize_transaction(signature, raw, address)
                if normalized:
                    transactions.append(normalized)

        first_seen = min((tx.block_time for tx in transactions if tx.block_time), default=None)
        limitations: list[str] = [
            "Provider archival retention beyond the returned recent window could not be verified.",
            "Token-transfer amounts are not normalized; only parsed native transfer amounts "
            "are scored.",
        ]
        if len(transactions) < len(signatures):
            limitations.append("Some transaction details were missing or could not be normalized.")
        if len(signatures) >= self.history_limit:
            limitations.append(
                f"History is capped at the configured {self.history_limit} most recent signatures."
            )
        if not transactions:
            limitations.append("No transaction history was returned by the configured RPC source.")
        result = WalletSignals(
            address=address,
            transactions=transactions,
            first_seen_at=first_seen,
            fetched_at=datetime.now(UTC),
            requested_history=self.history_limit,
            history_complete=(
                len(signatures) < self.history_limit and len(transactions) == len(signatures)
            ),
            limitations=limitations,
        )
        if self.cache is not None and self.cache_ttl > 0:
            try:
                await self.cache.set(cache_key, result.model_dump_json(), ex=self.cache_ttl)
            except Exception:
                pass
        return result

    async def _rpc_batch_transactions(self, signatures: list[str]) -> list[Any] | None:
        results: list[Any] = []
        for offset in range(0, len(signatures), 10):
            batch = signatures[offset : offset + 10]
            requests = [
                {
                    "jsonrpc": "2.0",
                    "id": index,
                    "method": "getTransaction",
                    "params": [
                        signature,
                        {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 0},
                    ],
                }
                for index, signature in enumerate(batch)
            ]
            payload = await self._rpc_batch_request(requests)
            if payload is None:
                return None
            by_id = {str(item.get("id")): item for item in payload if isinstance(item, dict)}
            if len(by_id) != len(batch):
                return None
            results.extend(by_id[str(index)].get("result") for index in range(len(batch)))
        return results

    async def _rpc_batch_request(
        self, requests: list[dict[str, Any]]
    ) -> list[dict[str, Any]] | None:
        async with self._semaphore:
            for attempt in range(2):
                try:
                    client = await self._get_client()
                    response = await client.post(self.endpoint, json=requests)
                    if response.status_code == 429 and attempt == 0:
                        try:
                            delay = min(float(response.headers.get("Retry-After", "1")), 5.0)
                        except ValueError:
                            delay = 1.0
                        await asyncio.sleep(max(delay, 0.1))
                        continue
                    response.raise_for_status()
                    payload = response.json()
                    if not isinstance(payload, list) or any(
                        isinstance(item, dict) and item.get("error") for item in payload
                    ):
                        return None
                    return payload
                except (
                    httpx.TimeoutException,
                    httpx.TransportError,
                    httpx.HTTPStatusError,
                    ValueError,
                ) as exc:
                    if attempt == 0:
                        await asyncio.sleep(0.2)
                        continue
                    raise ProviderUnavailable("Solana RPC is unavailable") from exc
        raise ProviderUnavailable("Solana RPC is unavailable")

    async def _rpc(self, method: str, params: list[Any]) -> Any:
        async with self._semaphore:
            for attempt in range(2):
                try:
                    client = await self._get_client()
                    response = await client.post(
                        self.endpoint,
                        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
                    )
                    if response.status_code == 429 and attempt == 0:
                        try:
                            delay = min(float(response.headers.get("Retry-After", "1")), 5.0)
                        except ValueError:
                            delay = 1.0
                        await asyncio.sleep(max(delay, 0.1))
                        continue
                    response.raise_for_status()
                    payload = response.json()
                    if payload.get("error"):
                        if attempt == 0:
                            await asyncio.sleep(0.2)
                            continue
                        raise ProviderUnavailable("Solana RPC returned an error")
                    return payload.get("result")
                except (
                    httpx.TimeoutException,
                    httpx.TransportError,
                    httpx.HTTPStatusError,
                    ValueError,
                ) as exc:
                    if attempt == 0:
                        await asyncio.sleep(0.2)
                        continue
                    raise ProviderUnavailable("Solana RPC is unavailable") from exc
            raise ProviderUnavailable("Solana RPC is unavailable")

    @staticmethod
    def _normalize_transaction(
        signature: str, raw: dict[str, Any], wallet: str
    ) -> WalletTransaction | None:
        tx = raw.get("transaction") or {}
        message = tx.get("message") or {}
        meta = raw.get("meta") or {}
        keys = message.get("accountKeys") or []
        addresses = [key if isinstance(key, str) else key.get("pubkey", "") for key in keys]
        programs = [
            str(instruction["programId"])
            for instruction in message.get("instructions", [])
            if instruction.get("programId")
        ]
        transfers: list[Transfer] = []
        for ix in message.get("instructions", []):
            parsed = ix.get("parsed") or {}
            info = parsed.get("info") or {}
            if parsed.get("type") == "transfer" and info.get("source") and info.get("destination"):
                try:
                    amount = int(info.get("lamports", 0))
                except (ValueError, TypeError):
                    amount = 0
                transfers.append(
                    Transfer(
                        source=info["source"],
                        destination=info["destination"],
                        amount=amount,
                        signature=signature,
                        block_time=_block_time(raw.get("blockTime")),
                    )
                )
        for inner in meta.get("innerInstructions", []):
            for ix in inner.get("instructions", []):
                parsed = ix.get("parsed") or {}
                info = parsed.get("info") or {}
                if (
                    parsed.get("type") == "transfer"
                    and info.get("source")
                    and info.get("destination")
                ):
                    try:
                        amount = int(info.get("lamports", 0))
                    except (ValueError, TypeError):
                        amount = 0
                    transfers.append(
                        Transfer(
                            source=info["source"],
                            destination=info["destination"],
                            amount=amount,
                            signature=signature,
                            block_time=_block_time(raw.get("blockTime")),
                        )
                    )
        if not addresses and not transfers:
            return None
        amounts = [transfer.amount for transfer in transfers if transfer.amount]
        return WalletTransaction(
            signature=signature,
            block_index=raw.get("slot"),
            block_time=_block_time(raw.get("blockTime")),
            program_ids=programs,
            amounts=amounts,
            transfers=transfers,
        )


def _block_time(value: Any) -> datetime | None:
    if not isinstance(value, (float, int)):
        return None
    return datetime.fromtimestamp(value, tz=UTC)
