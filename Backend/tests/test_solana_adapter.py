import asyncio
import json
from datetime import UTC, datetime

import httpx
import pytest

from credlayer.core.config import Settings
from credlayer.sybil.solana import ProviderUnavailable
from credlayer.sybil.solana import SolanaWalletSignalProvider


def test_solana_adapter_normalizes_transaction_and_transfer():
    tx = SolanaWalletSignalProvider._normalize_transaction(
        "signature-1",
        {
            "slot": 42,
            "blockTime": 1_797_465_600,
            "transaction": {
                "message": {
                    "accountKeys": [{"pubkey": "wallet-a"}],
                    "instructions": [
                        {
                            "programId": "11111111111111111111111111111111",
                            "parsed": {
                                "type": "transfer",
                                "info": {
                                    "source": "wallet-b",
                                    "destination": "wallet-a",
                                    "lamports": "2500",
                                },
                            },
                        },
                        {"programId": "TokenProgram"},
                    ],
                }
            },
            "meta": {"innerInstructions": []},
        },
        "wallet-a",
    )

    assert tx is not None
    assert tx.block_index == 42
    assert tx.program_ids == ["11111111111111111111111111111111", "TokenProgram"]
    assert tx.amounts == [2500]
    assert tx.transfers[0].source == "wallet-b"
    assert tx.transfers[0].destination == "wallet-a"
    assert tx.transfers[0].block_time == datetime.fromtimestamp(1_797_465_600, tz=UTC)


def test_failed_transaction_does_not_create_signals_or_reduce_completeness():
    async def run():
        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            if isinstance(body, list):
                return httpx.Response(
                    200,
                    json=[
                        {
                            "jsonrpc": "2.0",
                            "id": item["id"],
                            "result": {
                                "slot": 1,
                                "blockTime": 1_797_465_600,
                                "transaction": {
                                    "message": {
                                        "accountKeys": ["wallet-a", "wallet-b"],
                                        "instructions": [
                                            {
                                                "programId": "11111111111111111111111111111111",
                                                "parsed": {
                                                    "type": "transfer",
                                                    "info": {
                                                        "source": "wallet-b",
                                                        "destination": "wallet-a",
                                                        "lamports": 100,
                                                    },
                                                },
                                            }
                                        ],
                                    }
                                },
                                "meta": {"err": {"InstructionError": [0, "InsufficientFunds"]}},
                                "version": "legacy",
                            },
                        }
                        for item in body
                    ],
                )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": [{"signature": "failed-signature"}],
                },
            )

        provider = SolanaWalletSignalProvider(
            Settings(
                solana_rpc_url="https://rpc.example.invalid",
                solana_history_limit=2,
                signal_cache_ttl_seconds=0,
            )
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            return await provider.fetch("wallet-a")
        finally:
            await provider.close()

    signals = asyncio.run(run())
    assert signals.transactions == []
    assert signals.observed_history_count == 1
    assert signals.history_complete is True
    assert not any("missing" in limitation for limitation in signals.limitations)
    assert any("exchange" in limitation.lower() for limitation in signals.limitations)


def test_v1_json_parsed_and_system_account_creation_transfers_are_normalized():
    async def run():
        requests = []

        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            requests.append(body)
            if isinstance(body, list):
                return httpx.Response(
                    200,
                    json=[
                        {
                            "jsonrpc": "2.0",
                            "id": item["id"],
                            "result": {
                                "slot": 2,
                                "blockTime": 1_797_465_601,
                                "transaction": {
                                    "message": {
                                        "accountKeys": [
                                            {"pubkey": "wallet-a", "signer": True, "writable": True}
                                        ],
                                        "instructions": [
                                            {
                                                "programId": "11111111111111111111111111111111",
                                                "parsed": {
                                                    "type": "createAccount",
                                                    "info": {
                                                        "source": "funder",
                                                        "newAccount": "wallet-a",
                                                        "lamports": 2_000_000,
                                                        "seed": "seed-a",
                                                    },
                                                },
                                            }
                                        ],
                                    }
                                },
                                "meta": {
                                    "err": None,
                                    "innerInstructions": [
                                        {
                                            "index": 0,
                                            "instructions": [
                                                {
                                                    "programId": "11111111111111111111111111111111",
                                                    "parsed": {
                                                        "type": "createAccountWithSeed",
                                                        "info": {
                                                            "source": "funder-seeded",
                                                            "newAccount": "wallet-a",
                                                            "lamports": 1_750_000,
                                                            "seed": "seed-a",
                                                        },
                                                    },
                                                },
                                                {
                                                    "programId": "11111111111111111111111111111111",
                                                    "parsed": {
                                                        "type": "transferWithSeed",
                                                        "info": {
                                                            "source": "wallet-a",
                                                            "destination": "wallet-c",
                                                            "lamports": 1_500_000,
                                                        },
                                                    },
                                                },
                                            ],
                                        }
                                    ],
                                },
                                "version": 1,
                            },
                        }
                        for item in body
                    ],
                )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": [{"signature": "version-one"}],
                },
            )

        provider = SolanaWalletSignalProvider(
            Settings(
                solana_rpc_url="https://rpc.example.invalid",
                solana_history_limit=1,
                signal_cache_ttl_seconds=0,
            )
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            signals = await provider.fetch("wallet-a")
        finally:
            await provider.close()
        return requests, signals

    requests, signals = asyncio.run(run())
    assert requests[1][0]["params"][1]["maxSupportedTransactionVersion"] == 1
    assert len(signals.transactions) == 1
    assert [(t.source, t.destination, t.amount) for t in signals.transactions[0].transfers] == [
        ("funder", "wallet-a", 2_000_000),
        ("funder-seeded", "wallet-a", 1_750_000),
        ("wallet-a", "wallet-c", 1_500_000),
    ]


def test_unsupported_transaction_version_is_skipped_with_limitation():
    async def run():
        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            if isinstance(body, list):
                return httpx.Response(
                    200,
                    json=[
                        {
                            "jsonrpc": "2.0",
                            "id": body[0]["id"],
                            "error": {
                                "code": -32015,
                                "message": "Transaction version (1) is not supported",
                            },
                        }
                    ],
                )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": [{"signature": "unsupported-signature"}],
                },
            )

        provider = SolanaWalletSignalProvider(
            Settings(
                solana_rpc_url="https://rpc.example.invalid",
                solana_history_limit=1,
                signal_cache_ttl_seconds=0,
            )
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            return await provider.fetch("wallet-a")
        finally:
            await provider.close()

    signals = asyncio.run(run())
    assert signals.transactions == []
    assert not signals.history_complete
    assert any("unsupported transaction version" in x.lower() for x in signals.limitations)


def test_unsupported_version_is_also_skipped_after_batch_fallback():
    async def run():
        methods = []

        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            if isinstance(body, list):
                return httpx.Response(400, json={"error": "batch unsupported"})
            methods.append(body["method"])
            if body["method"] == "getSignaturesForAddress":
                result = [{"signature": "unsupported-single"}]
            else:
                return httpx.Response(
                    200,
                    json={
                        "jsonrpc": "2.0",
                        "id": body["id"],
                        "error": {
                            "code": -32015,
                            "message": "Transaction version (1) is not supported",
                        },
                    },
                )
            return httpx.Response(
                200, json={"jsonrpc": "2.0", "id": body["id"], "result": result}
            )

        provider = SolanaWalletSignalProvider(
            Settings(
                solana_rpc_url="https://rpc.example.invalid",
                solana_history_limit=2,
                signal_cache_ttl_seconds=0,
            )
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            return methods, await provider.fetch("wallet-a")
        finally:
            await provider.close()

    methods, signals = asyncio.run(run())
    assert methods == ["getSignaturesForAddress", "getTransaction"]
    assert signals.transactions == []
    assert not signals.history_complete
    assert any("unsupported transaction version" in x.lower() for x in signals.limitations)


def test_non_version_rpc_transaction_errors_still_fail():
    async def run():
        def handler(request: httpx.Request) -> httpx.Response:
            body = json.loads(request.content)
            if isinstance(body, list):
                return httpx.Response(
                    200,
                    json=[
                        {
                            "jsonrpc": "2.0",
                            "id": body[0]["id"],
                            "error": {"code": -32603, "message": "Internal error"},
                        }
                    ],
                )
            return httpx.Response(
                200,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "result": [{"signature": "broken-signature"}],
                },
            )

        provider = SolanaWalletSignalProvider(
            Settings(
                solana_rpc_url="https://rpc.example.invalid",
                signal_cache_ttl_seconds=0,
            )
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            await provider.fetch("wallet-a")
        finally:
            await provider.close()

    with pytest.raises(ProviderUnavailable) as error:
        asyncio.run(run())
    assert error.value.reason == "rpc_error"


def test_rate_limited_provider_fails_fast_without_fabricating_data():
    import asyncio

    import httpx
    import pytest

    from credlayer.core.config import Settings
    from credlayer.sybil import solana
    from credlayer.sybil.solana import ProviderUnavailable, SolanaWalletSignalProvider

    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        return httpx.Response(429, headers={"Retry-After": "0"})

    async def run():
        provider = SolanaWalletSignalProvider(
            Settings(solana_rpc_url="https://rpc.example.invalid", signal_cache_ttl_seconds=0)
        )
        provider._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            await provider.fetch("11111111111111111111111111111111")
        finally:
            await provider.close()

    with pytest.raises(ProviderUnavailable) as info:
        asyncio.run(run())
    assert info.value.reason == "rate_limited"
    assert calls["n"] == solana._MAX_ATTEMPTS
