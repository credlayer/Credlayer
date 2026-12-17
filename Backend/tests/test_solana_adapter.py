from datetime import UTC, datetime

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
