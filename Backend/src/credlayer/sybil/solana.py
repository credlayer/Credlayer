from __future__ import annotations

import asyncio
import hashlib
import json
import random
import threading
import time
import weakref
from datetime import UTC, datetime
from typing import Any

import httpx
import structlog
from redis.asyncio import Redis

from credlayer.core.config import Settings
from credlayer.sybil.funding import (
    SIGNATURE_PAGE_SIZE,
    FundingHistory,
    FundingResolver,
    first_incoming_transfer,
    load_service_labels,
)
from credlayer.sybil.models import Transfer, WalletSignals, WalletTransaction

logger = structlog.get_logger(__name__)

_BATCH_SIZE = 10
_MAX_ATTEMPTS = 3  # first try plus two bounded retries
_TX_OPTS = {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 1}
_SIGNAL_CACHE_MAX = 256
_UNSUPPORTED_TRANSACTION = object()
_local_cache: dict[str, tuple[float, str]] = {}


class ProviderUnavailable(Exception):
    """Internal provider failure. Detail fields are for logs, never for API responses."""

    def __init__(
        self,
        message: str,
        *,
        reason: str = "unavailable",
        method: str | None = None,
        status: int | None = None,
        detail: str | None = None,
    ) -> None:
        super().__init__(message)
        self.reason = reason
        self.method = method
        self.status = status
        self.detail = detail


class _BatchUnsupported(Exception):
    pass


def _funding_history_to_json(history: FundingHistory) -> str:
    return json.dumps(
        {
            "transactions": [tx.model_dump(mode="json") for tx in history.transactions],
            "complete": history.complete,
            "reason": history.reason,
        }
    )


def _funding_history_from_json(value: str) -> FundingHistory:
    payload = json.loads(value)
    return FundingHistory(
        transactions=[
            WalletTransaction.model_validate(item) for item in payload.get("transactions", [])
        ],
        complete=bool(payload.get("complete")),
        reason=payload.get("reason"),
    )


def _error_detail(error: Any) -> str:
    if isinstance(error, dict):
        return f"code={error.get('code')} message={str(error.get('message'))[:200]}"
    return str(error)[:200]


def _is_unsupported_transaction_error(error: Any) -> bool:
    if not isinstance(error, dict):
        return False
    message = str(error.get("message", "")).lower()
    return error.get("code") == -32015 or (
        "transaction version" in message
        and ("not supported" in message or "unsupported" in message)
    )


def _host(endpoint: str | None) -> str:
    try:
        return httpx.URL(endpoint or "").host or "unknown"
    except Exception:
        return "unknown"


def _backoff(attempt: int) -> float:
    return min(0.25 * (2 ** (attempt - 1)), 2.0) + random.uniform(0, 0.1)


def _retry_delay(response: httpx.Response, attempt: int) -> float:
    try:
        return min(max(float(response.headers.get("Retry-After", "")), 0.1), 2.0)
    except ValueError:
        return _backoff(attempt)


def _log_rpc(
    method: str, host: str, attempt: int, status: int | None, started: float, outcome: str
) -> None:
    logger.info(
        "solana_rpc_call",
        rpc_method=method,
        provider_host=host,
        attempt=attempt,
        http_status=status,
        outcome=outcome,
        duration_ms=round((time.perf_counter() - started) * 1000, 1),
    )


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
        self.deadline = settings.rpc_deadline_seconds
        self._semaphore = _shared_semaphore(settings.rpc_concurrency)
        self._client: httpx.AsyncClient | None = None
        self._client_lock = asyncio.Lock()
        self._history_tasks: dict[str, asyncio.Task[FundingHistory]] = {}
        self.label_version, labels = load_service_labels()
        self._funding_resolver = FundingResolver(labels)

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
        started = time.perf_counter()
        try:
            async with asyncio.timeout(self.deadline):
                return await self._fetch(address)
        except TimeoutError as exc:
            raise ProviderUnavailable(
                "Solana RPC exceeded the request deadline",
                reason="deadline_exceeded",
                method="fetch",
            ) from exc
        finally:
            logger.info(
                "wallet_signal_fetch",
                wallet=address,
                duration_ms=round((time.perf_counter() - started) * 1000, 1),
            )

    async def _fetch(self, address: str) -> WalletSignals:
        cache_material = (
            f"{self.endpoint or ''}:{address}:{self.history_limit}:{SIGNATURE_PAGE_SIZE}:"
            f"{self.label_version}"
        ).encode()
        cache_key = "sybil:wallet-signals:v4:" + hashlib.sha256(cache_material).hexdigest()
        if self.cache_ttl > 0:
            hit = _local_cache.get(cache_key)
            if hit and hit[0] > time.monotonic():
                return WalletSignals.model_validate_json(hit[1])
        if self.cache is not None and self.cache_ttl > 0:
            try:
                cached = await self.cache.get(cache_key)
                if cached:
                    return WalletSignals.model_validate_json(cached)
            except Exception:
                pass

        signatures, signatures_exhausted = await self._signature_history(address)
        signature_ids = [
            info["signature"]
            for info in signatures
            if isinstance(info, dict) and isinstance(info.get("signature"), str)
        ]
        raw_transactions = await self._rpc_batch_transactions(signature_ids)
        transactions: list[WalletTransaction] = []
        failed_transactions = 0
        unsupported_transactions = 0
        for signature, raw in zip(signature_ids, raw_transactions, strict=True):
            if raw is _UNSUPPORTED_TRANSACTION:
                unsupported_transactions += 1
                continue
            if raw:
                if isinstance(raw, dict) and (raw.get("meta") or {}).get("err"):
                    failed_transactions += 1
                    continue
                normalized = self._normalize_transaction(signature, raw, address)
                if normalized:
                    transactions.append(normalized)

        from credlayer.sybil.funding import STREAMFLOW_PROGRAM_ID

        usable_transactions = [
            tx for tx in transactions if STREAMFLOW_PROGRAM_ID not in tx.program_ids
        ]
        first_seen = min(
            (tx.block_time for tx in usable_transactions if tx.block_time), default=None
        )
        limitations: list[str] = [
            "Provider archival retention beyond the returned recent window could not be verified.",
            "Token-transfer amounts are not normalized; only parsed native transfer amounts "
            "are scored.",
            "The bundled exchange/bridge label list contains no verified production addresses; "
            "unlisted services may still appear as shared funders.",
        ]
        missing_details = (
            len(signature_ids) - len(transactions) - failed_transactions - unsupported_transactions
        )
        if missing_details > 0 or len(signature_ids) < len(signatures):
            limitations.append("Some transaction details were missing or could not be normalized.")
        if unsupported_transactions:
            limitations.append(
                f"{unsupported_transactions} transaction(s) used an unsupported transaction "
                "version and were skipped."
            )
        if not signatures_exhausted:
            limitations.append(
                f"History is capped at the configured {self.history_limit} most recent signatures."
            )
        if not transactions:
            limitations.append("No transaction history was returned by the configured RPC source.")
        result = WalletSignals(
            address=address,
            transactions=transactions,
            observed_history_count=len(transactions) + failed_transactions,
            first_seen_at=first_seen,
            fetched_at=datetime.now(UTC),
            requested_history=self.history_limit,
            history_complete=(
                signatures_exhausted
                and missing_details == 0
                and unsupported_transactions == 0
                and len(signature_ids) == len(signatures)
            ),
            limitations=limitations,
        )
        history_reason = (
            "history_cap"
            if not signatures_exhausted
            else "unsupported"
            if unsupported_transactions or len(signature_ids) != len(signatures)
            else "rpc_error"
            if missing_details > 0
            else None
        )
        root_history = FundingHistory(
            transactions=transactions,
            complete=result.history_complete,
            reason=history_reason,
        )
        funding = await self._funding_resolver.resolve(
            address,
            lambda candidate: asyncio.sleep(0, result=root_history)
            if candidate == address
            else self._cached_funding_history(candidate),
        )
        result.funding_status = funding.status
        result.funding_reason = funding.reason
        result.funding_source = funding.source
        result.funding_transfer_signature = funding.transfer_signature
        result.funding_amount_lamports = funding.amount_lamports
        result.funding_path = list(funding.path)
        result.funding_first_seen_at = funding.first_seen_at
        result.not_user_wallet = funding.not_user_wallet
        if self.cache_ttl > 0:
            if len(_local_cache) >= _SIGNAL_CACHE_MAX:
                _local_cache.pop(next(iter(_local_cache)), None)
            _local_cache[cache_key] = (
                time.monotonic() + self.cache_ttl,
                result.model_dump_json(),
            )
        if self.cache is not None and self.cache_ttl > 0:
            try:
                await self.cache.set(cache_key, result.model_dump_json(), ex=self.cache_ttl)
            except Exception:
                pass
        return result

    async def _signature_history(self, address: str) -> tuple[list[dict[str, Any]], bool]:
        signatures: list[dict[str, Any]] = []
        before: str | None = None
        exhausted = False
        while len(signatures) < self.history_limit:
            request_limit = min(SIGNATURE_PAGE_SIZE, self.history_limit - len(signatures))
            params: list[Any] = [address, {"limit": request_limit}]
            if before:
                params[1]["before"] = before
            result = await self._rpc("getSignaturesForAddress", params)
            if not isinstance(result, list):
                raise ProviderUnavailable(
                    "Solana RPC returned a malformed signature page",
                    reason="malformed_response",
                    method="getSignaturesForAddress",
                )
            page = result
            if not page:
                exhausted = True
                break
            signatures.extend(item for item in page if isinstance(item, dict))
            if len(page) < request_limit:
                exhausted = True
                break
            last_signature = page[-1].get("signature") if isinstance(page[-1], dict) else None
            if not isinstance(last_signature, str):
                break
            before = last_signature
        return signatures[: self.history_limit], exhausted

    async def _cached_funding_history(self, address: str) -> FundingHistory:
        cache_material = (
            f"{self.endpoint or ''}:{address}:{self.history_limit}:{SIGNATURE_PAGE_SIZE}:"
            f"{self.label_version}"
        ).encode()
        cache_key = "sybil:funding-history:v1:" + hashlib.sha256(cache_material).hexdigest()
        if self.cache_ttl > 0:
            cached = _local_cache.get(cache_key)
            if cached and cached[0] > time.monotonic():
                return _funding_history_from_json(cached[1])
            if self.cache is not None:
                try:
                    cached_value = await self.cache.get(cache_key)
                    if cached_value:
                        payload = (
                            cached_value.decode()
                            if isinstance(cached_value, bytes)
                            else cached_value
                        )
                        return _funding_history_from_json(payload)
                except Exception:
                    pass
        task = self._history_tasks.get(cache_key)
        if task is None:
            task = asyncio.create_task(self._fetch_funding_history(address))
            self._history_tasks[cache_key] = task
        try:
            history = await task
        finally:
            if task.done():
                self._history_tasks.pop(cache_key, None)
        payload = _funding_history_to_json(history)
        if self.cache_ttl > 0:
            if len(_local_cache) >= _SIGNAL_CACHE_MAX:
                _local_cache.pop(next(iter(_local_cache)), None)
            _local_cache[cache_key] = (time.monotonic() + self.cache_ttl, payload)
            if self.cache is not None:
                try:
                    await self.cache.set(cache_key, payload, ex=self.cache_ttl)
                except Exception:
                    pass
        return history

    async def _fetch_funding_history(self, address: str) -> FundingHistory:
        signatures, exhausted = await self._signature_history(address)
        signature_ids = [
            item["signature"]
            for item in signatures
            if isinstance(item.get("signature"), str)
        ]
        if len(signature_ids) != len(signatures):
            return FundingHistory([], complete=False, reason="unsupported")
        if not exhausted:
            return FundingHistory([], complete=False, reason="history_cap")
        transactions = []
        oldest_first = list(reversed(signature_ids))
        for offset in range(0, len(oldest_first), _BATCH_SIZE):
            batch = oldest_first[offset : offset + _BATCH_SIZE]
            raw_transactions = await self._rpc_batch_transactions(batch)
            for signature, raw in zip(batch, raw_transactions, strict=True):
                if raw is _UNSUPPORTED_TRANSACTION:
                    return FundingHistory(transactions, complete=False, reason="unsupported")
                if raw is None:
                    return FundingHistory(transactions, complete=False, reason="rpc_error")
                if isinstance(raw, dict) and (raw.get("meta") or {}).get("err"):
                    continue
                if isinstance(raw, dict):
                    normalized = self._normalize_transaction(signature, raw, address)
                    if normalized is None:
                        return FundingHistory(transactions, complete=False, reason="unsupported")
                    transactions.append(normalized)
                    if first_incoming_transfer(address, [normalized]):
                        return FundingHistory(transactions, complete=True)
        return FundingHistory(transactions, complete=True)

    async def _rpc_batch_transactions(self, signatures: list[str]) -> list[Any]:
        """Fetch transactions in concurrent batches; never fabricate missing data.

        If the provider rejects JSON-RPC batches outright, fall back to bounded
        concurrent single calls. Any provider error for a requested transaction
        raises ProviderUnavailable instead of silently dropping it.
        """
        chunks = [signatures[i : i + _BATCH_SIZE] for i in range(0, len(signatures), _BATCH_SIZE)]
        if not chunks:
            return []
        try:
            chunk_results = await asyncio.gather(*(self._batch_chunk(chunk) for chunk in chunks))
        except _BatchUnsupported:
            return list(
                await asyncio.gather(
                    *(self._single_transaction(sig) for sig in signatures)
                )
            )
        return [item for chunk in chunk_results for item in chunk]

    async def _batch_chunk(self, batch: list[str]) -> list[Any]:
        requests = [
            {"jsonrpc": "2.0", "id": i, "method": "getTransaction", "params": [sig, _TX_OPTS]}
            for i, sig in enumerate(batch)
        ]
        payload = await self._post("getTransaction[batch]", requests, batch=True)
        if not isinstance(payload, list):
            raise ProviderUnavailable(
                "Solana RPC returned a malformed batch response",
                reason="malformed_response",
                method="getTransaction[batch]",
            )
        by_id = {str(item.get("id")): item for item in payload if isinstance(item, dict)}
        out: list[Any] = []
        for i in range(len(batch)):
            item = by_id.get(str(i))
            if item is None:
                raise ProviderUnavailable(
                    "Solana RPC batch response was missing entries",
                    reason="incomplete_batch",
                    method="getTransaction[batch]",
                )
            if item.get("error"):
                if _is_unsupported_transaction_error(item["error"]):
                    out.append(_UNSUPPORTED_TRANSACTION)
                    continue
                raise ProviderUnavailable(
                    "Solana RPC returned an error for a transaction",
                    reason="rpc_error",
                    method="getTransaction[batch]",
                    detail=_error_detail(item["error"]),
                )
            out.append(item.get("result"))
        return out

    async def _single_transaction(self, signature: str) -> Any:
        try:
            return await self._rpc("getTransaction", [signature, _TX_OPTS])
        except ProviderUnavailable as exc:
            if exc.reason == "rpc_error" and (
                "-32015" in (exc.detail or "")
                or "transaction version" in (exc.detail or "").lower()
                and (
                    "not supported" in (exc.detail or "").lower()
                    or "unsupported" in (exc.detail or "").lower()
                )
            ):
                return _UNSUPPORTED_TRANSACTION
            raise

    async def _rpc(self, method: str, params: list[Any]) -> Any:
        payload = await self._post(
            method, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
        )
        if not isinstance(payload, dict):
            raise ProviderUnavailable(
                "Solana RPC returned a malformed response",
                reason="malformed_response",
                method=method,
            )
        if payload.get("error"):
            raise ProviderUnavailable(
                "Solana RPC returned an error",
                reason="rpc_error",
                method=method,
                detail=_error_detail(payload["error"]),
            )
        return payload.get("result")

    async def _post(self, label: str, body: Any, *, batch: bool = False) -> Any:
        """POST with bounded retries (429/5xx/transport) and a timing log per attempt."""
        host = _host(self.endpoint)
        last: ProviderUnavailable | None = None
        for attempt in range(1, _MAX_ATTEMPTS + 1):
            started = time.perf_counter()
            status: int | None = None
            delay = 0.0
            try:
                async with self._semaphore:
                    client = await self._get_client()
                    response = await client.post(self.endpoint, json=body)
                status = response.status_code
                if status == 429 or status >= 500:
                    reason = "rate_limited" if status == 429 else "provider_5xx"
                    delay = _retry_delay(response, attempt)
                    last = ProviderUnavailable(
                        "Solana RPC is unavailable", reason=reason, method=label, status=status
                    )
                elif status >= 400:
                    if batch and status != 401:
                        raise _BatchUnsupported
                    raise ProviderUnavailable(
                        "Solana RPC rejected the request",
                        reason="auth_failed" if status in (401, 403) else "bad_request",
                        method=label,
                        status=status,
                    )
                else:
                    try:
                        result = response.json()
                    except ValueError as exc:
                        raise ProviderUnavailable(
                            "Solana RPC returned invalid JSON",
                            reason="malformed_response",
                            method=label,
                            status=status,
                        ) from exc
                    _log_rpc(label, host, attempt, status, started, "ok")
                    return result
            except _BatchUnsupported:
                _log_rpc(label, host, attempt, status, started, "batch_unsupported")
                raise
            except ProviderUnavailable as exc:
                _log_rpc(label, host, attempt, status, started, exc.reason)
                raise
            except httpx.TimeoutException as exc:
                last = ProviderUnavailable("Solana RPC timed out", reason="timeout", method=label)
                last.__cause__ = exc
                delay = _backoff(attempt)
            except httpx.TransportError as exc:
                last = ProviderUnavailable(
                    "Solana RPC connection failed", reason="transport_error", method=label
                )
                last.__cause__ = exc
                delay = _backoff(attempt)
            _log_rpc(label, host, attempt, status, started, last.reason if last else "error")
            if attempt < _MAX_ATTEMPTS:
                await asyncio.sleep(delay)
        assert last is not None
        raise last

    @staticmethod
    def _normalize_transaction(
        signature: str, raw: dict[str, Any], wallet: str
    ) -> WalletTransaction | None:
        tx = raw.get("transaction") or {}
        message = tx.get("message") or {}
        meta = raw.get("meta") or {}
        if meta.get("err"):
            return None
        keys = message.get("accountKeys") or []
        addresses = [key if isinstance(key, str) else key.get("pubkey", "") for key in keys]
        instructions = list(message.get("instructions", []))
        instructions.extend(
            ix
            for inner in meta.get("innerInstructions", [])
            for ix in inner.get("instructions", [])
        )
        programs = [
            str(instruction["programId"])
            for instruction in instructions
            if instruction.get("programId")
        ]
        transfers: list[Transfer] = []
        for ix in instructions:
            transfer = _normalize_transfer(ix, signature, raw.get("blockTime"))
            if transfer is not None:
                transfers.append(transfer)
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


def _normalize_transfer(
    instruction: dict[str, Any], signature: str, block_time: Any
) -> Transfer | None:
    parsed = instruction.get("parsed") or {}
    info = parsed.get("info") or {}
    instruction_type = parsed.get("type")
    if instruction_type in ("transfer", "transferWithSeed"):
        source = info.get("source")
        destination = info.get("destination")
    elif instruction_type in ("createAccount", "createAccountWithSeed"):
        source = info.get("source")
        destination = info.get("newAccount")
    else:
        return None
    if not source or not destination:
        return None
    try:
        amount = int(info.get("lamports", 0))
    except (ValueError, TypeError):
        amount = 0
    return Transfer(
        source=source,
        destination=destination,
        amount=amount,
        signature=signature,
        block_time=_block_time(block_time),
    )


def _block_time(value: Any) -> datetime | None:
    if not isinstance(value, (float, int)):
        return None
    return datetime.fromtimestamp(value, tz=UTC)
