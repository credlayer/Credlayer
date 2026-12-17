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
