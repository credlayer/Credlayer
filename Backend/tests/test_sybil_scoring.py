from datetime import UTC, datetime, timedelta

import pytest

from credlayer.sybil.models import SignalThresholds, Transfer, WalletSignals, WalletTransaction
from credlayer.sybil.scorer import Scorer
from credlayer.sybil.solana import SolanaWalletSignalProvider

NOW = datetime(2026, 12, 17, tzinfo=UTC)


def wallet(address: str, *, transfers=None, txs=None, first=None) -> WalletSignals:
    transactions = (
        txs
        if txs is not None
        else [
            WalletTransaction(
                signature=f"sig-{address}",
                block_index=100,
                block_time=NOW,
                program_ids=["prog"],
                amounts=[42],
                transfers=transfers or [],
            )
        ]
    )
    return WalletSignals(
        address=address,
        transactions=transactions,
        first_seen_at=first or NOW,
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )


def names(result):
    assessments, _ = result
    return {factor.name for assessment in assessments for factor in assessment.factors}


def test_shared_funding_signal_and_cluster():
    source = "funder"
    a, b = "wallet-a", "wallet-b"
    signals = [
        wallet(
            a,
            transfers=[
                Transfer(
                    source=source,
                    destination=a,
                    amount=1_000_010,
                    signature="fund-a",
                    block_time=NOW,
                )
            ],
        ),
        wallet(
            b,
            transfers=[
                Transfer(
                    source=source,
                    destination=b,
                    amount=1_000_011,
                    signature="fund-b",
                    block_time=NOW + timedelta(minutes=2),
                )
            ],
        ),
    ]
    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert "shared_funding_source" in names((assessments, clusters))
    assert clusters and set(clusters[0].members) == {a, b}


def test_five_wallets_from_one_source_get_one_factor_per_wallet():
    source = "one-source"
    signals = [
        wallet(
            f"wallet-{i}",
            transfers=[
                Transfer(
                    source=source,
                    destination=f"wallet-{i}",
                    amount=1_000_000 + i,
                    signature=f"fund-{i}",
                    block_time=NOW + timedelta(seconds=i),
                )
            ],
        )
        for i in range(5)
    ]

    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert all(
        sum(f.name == "shared_funding_source" for f in assessment.factors) == 1
        for assessment in assessments
    )
    assert len(clusters) == 1
    assert set(clusters[0].members) == {f"wallet-{i}" for i in range(5)}
    assert sum(f.name == "shared_funding_source" for f in clusters[0].shared_signals) == 1


def test_dust_transfers_do_not_form_a_funding_cluster_or_fan_pattern():
    source = "dust-source"
    signals = [
        wallet(
            f"recipient-{i}",
            txs=[
                WalletTransaction(
                    signature=f"dust-{i}",
                    block_index=i,
                    transfers=[
                        Transfer(
                            source=source,
                            destination=f"recipient-{i}",
                            amount=1,
                            signature=f"dust-{i}",
                            block_time=NOW,
                        )
                    ],
                )
            ],
        )
        for i in range(3)
    ]
    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert not clusters
    assert all("shared_funding_source" not in {f.name for f in a.factors} for a in assessments)
    assert all("fan_in_out" not in {f.name for f in a.factors} for a in assessments)


def test_dust_fan_out_is_ignored():
    sender = "dust-sender"
    recipients = [f"dust-recipient-{i}" for i in range(3)]
    signals = [
        wallet(
            sender,
            txs=[
                WalletTransaction(
                    signature="dust-fanout",
                    block_index=0,
                    transfers=[
                        Transfer(
                            source=sender,
                            destination=recipient,
                            amount=1,
                            signature=f"dust-{recipient}",
                            block_time=NOW,
                        )
                        for recipient in recipients
                    ],
                )
            ],
        ),
        *[
            wallet(
                recipient,
                txs=[WalletTransaction(signature=f"other-{recipient}", block_index=index + 1)],
            )
            for index, recipient in enumerate(recipients)
        ],
    ]
    assessments, clusters = Scorer().score(
        signals, SignalThresholds(fan_threshold=3, sync_wallet_count=3)
    )
    assert not clusters
    assert all("fan_in_out" not in {f.name for f in a.factors} for a in assessments)


def test_create_account_funding_is_detected():
    signals = []
    for i in range(3):
        address = f"created-{i}"
        normalized = SolanaWalletSignalProvider._normalize_transaction(
            f"create-{i}",
            {
                "slot": i,
                "blockTime": int((NOW + timedelta(seconds=i)).timestamp()),
                "transaction": {
                    "message": {
                        "accountKeys": [address, "creator"],
                        "instructions": [
                            {
                                "programId": "11111111111111111111111111111111",
                                "parsed": {
                                    "type": "createAccount",
                                    "info": {
                                        "source": "creator",
                                        "newAccount": address,
                                        "lamports": 2_000_000,
                                    },
                                },
                            }
                        ],
                    }
                },
                "meta": {"err": None},
            },
            address,
        )
        assert normalized is not None
        signals.append(wallet(address, txs=[normalized]))
    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert all("shared_funding_source" in {f.name for f in a.factors} for a in assessments)
    assert len(clusters) == 1


def test_small_transfers_are_ignored_by_repeated_amount_pattern():
    signals = [
        wallet(
            f"small-{i}",
            txs=[
                WalletTransaction(
                    signature=f"small-sig-{i}",
                    block_index=i,
                    amounts=[1],
                    program_ids=[f"app-{i}"],
                )
            ],
        )
        for i in range(3)
    ]
    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert not clusters
    assert all(
        "repeated_identical_behavior" not in {f.name for f in a.factors} for a in assessments
    )


def test_generic_compute_budget_and_jupiter_sequences_do_not_form_cluster():
    generic_programs = [
        "ComputeBudget111111111111111111111111111111",
        "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
    ]
    signals = [
        wallet(
            f"generic-{i}",
            txs=[
                WalletTransaction(
                    signature=f"generic-sig-{i}",
                    block_index=i,
                    program_ids=generic_programs,
                )
            ],
        )
        for i in range(3)
    ]

    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert not clusters
    assert all(
        "repeated_identical_behavior" not in {f.name for f in a.factors} for a in assessments
    )


def test_repeated_behavior_has_at_most_one_factor_per_pattern_type_and_wallet():
    signals = [
        wallet(
            f"pattern-{i}",
            txs=[
                WalletTransaction(
                    signature=f"pattern-a-{i}",
                    block_index=i,
                    program_ids=["application-program"],
                    amounts=[2_000_000 if i < 3 else 3_000_000],
                ),
                *(
                    [
                        WalletTransaction(
                            signature=f"pattern-b-{i}",
                            block_index=i + 10,
                            program_ids=["application-program"],
                            amounts=[3_000_000],
                        )
                    ]
                    if i in (1, 2)
                    else []
                ),
            ],
        )
        for i in range(4)
    ]
    assessments, _ = Scorer().score(
        signals,
        SignalThresholds(repeated_behavior_min=3, weights={"repeated_identical_behavior": 10}),
    )
    assert all(
        sum(f.name == "repeated_identical_behavior" for f in assessment.factors) <= 2
        for assessment in assessments
    )


def test_minimum_funding_amount_is_configurable():
    signals = [
        wallet(
            address,
            transfers=[
                Transfer(
                    source="small-but-configured",
                    destination=address,
                    amount=500,
                    signature=f"fund-{address}",
                    block_time=NOW,
                )
            ],
        )
        for address in ("configured-a", "configured-b")
    ]
    assessments, clusters = Scorer().score(signals, SignalThresholds(min_funding_lamports=500))
    assert all("shared_funding_source" in {f.name for f in a.factors} for a in assessments)
    assert len(clusters) == 1


def test_synchronized_activity_signal():
    signals = [wallet(f"w{i}") for i in range(3)]
    assert "synchronized_activity" in names(Scorer().score(signals, SignalThresholds()))


def test_synchronized_activity_uses_sliding_block_time_window():
    start = datetime.fromtimestamp(4, UTC)
    signals = [
        wallet(
            f"time-window-{i}",
            txs=[
                WalletTransaction(
                    signature=f"time-window-sig-{i}",
                    block_index=100 + i,
                    block_time=start + timedelta(seconds=offset),
                    program_ids=["application-program"],
                )
            ],
        )
        for i, offset in enumerate((0, 1, 5))
    ]

    assert "synchronized_activity" in names(Scorer().score(signals, SignalThresholds()))


def test_synchronized_activity_does_not_use_slot_when_block_time_exists():
    start = datetime.fromtimestamp(0, UTC)
    signals = [
        wallet(
            f"timed-slot-{i}",
            txs=[
                WalletTransaction(
                    signature=f"timed-slot-sig-{i}",
                    block_index=4242,
                    block_time=start + timedelta(seconds=offset),
                    program_ids=["application-program"],
                )
            ],
        )
        for i, offset in enumerate((0, 6, 12))
    ]

    assert "synchronized_activity" not in names(Scorer().score(signals, SignalThresholds()))


def test_synchronized_activity_falls_back_to_slot_only_for_missing_block_time():
    signals = [
        wallet(
            f"slot-fallback-{i}",
            txs=[
                WalletTransaction(
                    signature=f"slot-fallback-sig-{i}",
                    block_index=4242,
                    program_ids=["application-program"],
                )
            ],
        )
        for i in range(3)
    ]

    assert "synchronized_activity" in names(Scorer().score(signals, SignalThresholds()))


def test_synchronized_activity_does_not_mix_slot_fallback_with_block_time():
    start = datetime.fromtimestamp(0, UTC)
    signals = [
        wallet(
            "mixed-slot-a",
            txs=[
                WalletTransaction(
                    signature="mixed-slot-a",
                    block_index=4242,
                    block_time=start,
                    program_ids=["application-program"],
                )
            ],
        ),
        wallet(
            "mixed-slot-b",
            txs=[
                WalletTransaction(
                    signature="mixed-slot-b",
                    block_index=4242,
                    block_time=start + timedelta(seconds=6),
                    program_ids=["application-program"],
                )
            ],
        ),
        wallet(
            "mixed-slot-missing",
            txs=[
                WalletTransaction(
                    signature="mixed-slot-missing",
                    block_index=4242,
                    program_ids=["application-program"],
                )
            ],
        ),
    ]

    assert "synchronized_activity" not in names(Scorer().score(signals, SignalThresholds()))


def test_synchronized_activity_requires_same_non_generic_program_list():
    start = datetime.fromtimestamp(0, UTC)
    different_programs = [
        wallet(
            f"different-program-{i}",
            txs=[
                WalletTransaction(
                    signature=f"different-program-sig-{i}",
                    block_time=start,
                    program_ids=[f"application-program-{i}"],
                )
            ],
        )
        for i in range(3)
    ]
    generic_programs = [
        "ComputeBudget111111111111111111111111111111",
        "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
    ]
    generic_only = [
        wallet(
            f"generic-activity-{i}",
            txs=[
                WalletTransaction(
                    signature=f"generic-activity-sig-{i}",
                    block_time=start,
                    program_ids=generic_programs,
                )
            ],
        )
        for i in range(3)
    ]

    thresholds = SignalThresholds()
    assert "synchronized_activity" not in names(Scorer().score(different_programs, thresholds))
    assert "synchronized_activity" not in names(Scorer().score(generic_only, thresholds))


def test_synchronized_activity_uses_five_second_default_window():
    start = datetime.fromtimestamp(0, UTC)
    signals = [
        wallet(
            f"default-window-{i}",
            txs=[
                WalletTransaction(
                    signature=f"default-window-sig-{i}",
                    block_time=start + timedelta(seconds=offset),
                    program_ids=["application-program"],
                )
            ],
        )
        for i, offset in enumerate((0, 5, 10))
    ]
    thresholds = SignalThresholds()

    assert thresholds.sync_window_seconds == 5
    assert "synchronized_activity" not in names(Scorer().score(signals, thresholds))


def test_synchronized_program_match_is_not_counted_twice_for_risk():
    start = datetime.fromtimestamp(100, UTC)
    signals = []
    for wallet_index, offset in enumerate((0, 1, 2, 3, 2, 1)):
        transactions = [
            WalletTransaction(
                signature=f"launch-{wallet_index}",
                block_time=start + timedelta(seconds=offset),
                program_ids=["launch-program"],
            )
        ]
        signals.append(wallet(f"unrelated-wallet-{wallet_index}", txs=transactions))

    assessments, _ = Scorer().score(signals, SignalThresholds())
    assert all(assessment.risk_level == "low" for assessment in assessments)
    assert all(
        [factor.name for factor in assessment.factors].count("synchronized_activity") == 1
        for assessment in assessments
    )
    assert all(
        "repeated_identical_behavior" not in {factor.name for factor in assessment.factors}
        for assessment in assessments
    )

    high_sync_weight = SignalThresholds(weights={"synchronized_activity": 40})
    weighted_assessments, _ = Scorer().score(signals, high_sync_weight)
    assert all(assessment.risk_level == "low" for assessment in weighted_assessments)

    independent_thresholds = SignalThresholds(campaign_started_at=NOW)
    independent_assessments, _ = Scorer().score(signals, independent_thresholds)
    assert all(assessment.risk_level == "medium" for assessment in independent_assessments)


def test_synchronized_activity_adds_at_most_one_factor_per_wallet():
    start = datetime.fromtimestamp(0, UTC)
    signals = [
        wallet(
            "overlapping-a",
            txs=[
                WalletTransaction(
                    signature="overlapping-a-first",
                    block_time=start,
                    program_ids=["application-program"],
                ),
                WalletTransaction(
                    signature="overlapping-a-second",
                    block_time=start + timedelta(seconds=40),
                    program_ids=["application-program"],
                ),
            ],
        ),
        wallet(
            "overlapping-b",
            txs=[
                WalletTransaction(
                    signature="overlapping-b",
                    block_time=start,
                    program_ids=["application-program"],
                )
            ],
        ),
        wallet(
            "overlapping-c",
            txs=[
                WalletTransaction(
                    signature="overlapping-c",
                    block_time=start + timedelta(seconds=40),
                    program_ids=["application-program"],
                )
            ],
        ),
    ]

    assessments, _ = Scorer().score(signals, SignalThresholds(sync_wallet_count=2))

    assert all(
        sum(factor.name == "synchronized_activity" for factor in assessment.factors) == 1
        for assessment in assessments
    )


def test_fresh_wallet_signal_is_relative_to_campaign():
    signals = [wallet("fresh", first=NOW - timedelta(hours=2))]
    thresholds = SignalThresholds(campaign_started_at=NOW)
    assert "fresh_wallet" in names(Scorer().score(signals, thresholds))


def test_repeated_behavior_signal():
    signals = [
        wallet(
            f"w{i}",
            txs=[
                WalletTransaction(
                    signature=f"repeated-{i}",
                    block_time=NOW + timedelta(seconds=10 * i),
                    program_ids=["prog"],
                )
            ],
        )
        for i in range(3)
    ]
    thresholds = SignalThresholds(repeated_behavior_min=3)
    assert "repeated_identical_behavior" in names(Scorer().score(signals, thresholds))


def test_fan_out_signal():
    sender = "w0"
    transfers = [
        Transfer(
            source=sender,
            destination=f"w{i}",
            amount=1_000_000 + i,
            signature=f"tx-{i}",
            block_time=NOW,
        )
        for i in range(1, 4)
    ]
    signals = [wallet(sender, transfers=transfers), *(wallet(f"w{i}") for i in range(1, 4))]
    assert "fan_in_out" in names(Scorer().score(signals, SignalThresholds(fan_threshold=3)))


def test_little_history_signal():
    sparse = wallet("sparse", txs=[WalletTransaction(signature="one")])
    assert "very_little_history" in names(Scorer().score([sparse], SignalThresholds()))


def test_empty_history_is_unknown_not_low_risk():
    empty = wallet("empty", txs=[])
    assessments, clusters = Scorer().score([empty], SignalThresholds())
    assert not clusters
    assert assessments[0].risk_level == "unknown"
    assert assessments[0].risk_score is None
    assert assessments[0].factors == []
    assert assessments[0].confidence == 0
    assert assessments[0].data_coverage == 0


def test_failed_rpc_transactions_do_not_reduce_partial_history_coverage():
    partial = WalletSignals(
        address="partial",
        transactions=[WalletTransaction(signature="one-success")],
        fetched_at=NOW,
        requested_history=10,
        history_complete=False,
        observed_history_count=2,
    )
    assessments, _ = Scorer().score([partial], SignalThresholds())
    assert assessments[0].data_coverage == 0.2


def test_weights_must_be_valid():
    with pytest.raises(ValueError):
        Scorer().score([wallet("w")], SignalThresholds(weights={"not_a_signal": 4}))


def test_risk_thresholds_are_configurable_and_ordered():
    sparse = wallet("sparse", txs=[WalletTransaction(signature="one")])
    thresholds = SignalThresholds(
        weights={"very_little_history": 40},
        medium_risk_threshold=20,
        high_risk_threshold=40,
    )
    assessment, _ = Scorer().score([sparse], thresholds)
    assert assessment[0].risk_level == "high"
    with pytest.raises(ValueError):
        Scorer().score(
            [sparse],
            SignalThresholds(medium_risk_threshold=50, high_risk_threshold=50),
        )
