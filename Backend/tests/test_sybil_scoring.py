from datetime import UTC, datetime, timedelta

import pytest

from credlayer.sybil.models import SignalThresholds, Transfer, WalletSignals, WalletTransaction
from credlayer.sybil.scorer import Scorer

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
                    amount=10,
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
                    amount=11,
                    signature="fund-b",
                    block_time=NOW + timedelta(minutes=2),
                )
            ],
        ),
    ]
    assessments, clusters = Scorer().score(signals, SignalThresholds())
    assert "shared_funding_source" in names((assessments, clusters))
    assert clusters and set(clusters[0].members) == {a, b}


def test_synchronized_activity_signal():
    signals = [wallet(f"w{i}") for i in range(3)]
    assert "synchronized_activity" in names(Scorer().score(signals, SignalThresholds()))


def test_fresh_wallet_signal_is_relative_to_campaign():
    signals = [wallet("fresh", first=NOW - timedelta(hours=2))]
    thresholds = SignalThresholds(campaign_started_at=NOW)
    assert "fresh_wallet" in names(Scorer().score(signals, thresholds))


def test_repeated_behavior_signal():
    signals = [wallet(f"w{i}") for i in range(3)]
    thresholds = SignalThresholds(repeated_behavior_min=3)
    assert "repeated_identical_behavior" in names(Scorer().score(signals, thresholds))


def test_fan_out_signal():
    sender = "w0"
    transfers = [
        Transfer(
            source=sender,
            destination=f"w{i}",
            amount=i,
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
