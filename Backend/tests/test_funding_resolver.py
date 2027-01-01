from __future__ import annotations

import asyncio
from datetime import UTC, datetime

from credlayer.sybil.funding import FundingHistory, FundingResolver, ServiceLabel, is_ed25519_point
from credlayer.sybil.models import SignalThresholds, Transfer, WalletSignals, WalletTransaction
from credlayer.sybil.scorer import Scorer

NOW = datetime(2026, 12, 17, tzinfo=UTC)
STREAMFLOW_PROGRAM = "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m"
SERVICE = "11111111111111111111111111111113"
WALLET = "11111111111111111111111111111111"
FUNDER = "unlabelled-funder-fixture"
OPERATOR = "CiDwVBFgWV9E5MvXWoLgnEgn2hK7rJikbvfWavzAQz3"
SCREENED_WALLETS = [
    "4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM",
    "GcdayuLaLyrdmUu324nahyv33G5poQdLUEZ1nEytDeP",
    "LX3EUdRUBUa3TbsYXLEUdj9J3prXkWXvLYSWyYyc2Jj",
    "QRSsyMWN1yHT9ir42bgNZUNZ4PdEhcSWCrL2AryKpy5",
    "c8fpTXm3XTRgE5maYQ24Li4L65wMYvAFomzXknxVEx7",
]


def incoming(wallet: str, source: str, signature: str) -> WalletTransaction:
    return WalletTransaction(
        signature=signature,
        block_time=NOW,
        transfers=[
            Transfer(
                source=source,
                destination=wallet,
                amount=2_000_000,
                signature=signature,
                block_time=NOW,
            )
        ],
    )


def test_off_curve_address_is_detected():
    assert is_ed25519_point(bytes(32)) is True
    assert is_ed25519_point(bytes([0xFF]) * 32) is False


def test_exchange_funded_wallet_is_labeled_and_not_resolved_as_shared_funder():
    histories = {
        WALLET: FundingHistory([incoming(WALLET, SERVICE, "wallet-in")], complete=True),
    }

    async def load(address):
        return histories[address]

    labels = {
        SERVICE: ServiceLabel(
            "Example Exchange", "https://example.invalid", "2026-12-01"
        )
    }
    resolver = FundingResolver(labels)
    service_wallet = asyncio.run(resolver.resolve(SERVICE, load))
    funded_wallet = asyncio.run(resolver.resolve(WALLET, load))
    assert service_wallet.status == "known_service"
    assert funded_wallet.status == "funded_by_known_service"
    assert funded_wallet.source == SERVICE
    assert funded_wallet.transfer_signature == "wallet-in"
    assert funded_wallet.path == (WALLET, SERVICE)
    assert funded_wallet.amount_lamports == 2_000_000
    assert funded_wallet.first_seen_at == NOW


def test_wallets_funded_by_labeled_exchange_exclude_only_that_transfer_from_rules():
    other_shared_source = SCREENED_WALLETS[3]
    wallets = [
        WalletSignals(
            address=SCREENED_WALLETS[i],
            transactions=[
                WalletTransaction(
                    signature=f"fund-{i}",
                    block_index=4242,
                    block_time=NOW,
                    program_ids=["application-program"],
                    amounts=[2_000_000],
                    transfers=[
                        Transfer(
                            source=SERVICE,
                            destination=SCREENED_WALLETS[i],
                            amount=2_000_000,
                            signature=f"service-fund-{i}",
                            block_time=NOW,
                        ),
                        Transfer(
                            source=other_shared_source,
                            destination=SCREENED_WALLETS[i],
                            amount=2_100_000 + i,
                            signature=f"other-fund-{i}",
                            block_time=NOW,
                        ),
                    ],
                )
            ],
            funding_status="funded_by_known_service",
            funding_source=SERVICE,
            funding_transfer_signature=f"service-fund-{i}",
            funding_amount_lamports=2_000_000,
            funding_first_seen_at=NOW,
            fetched_at=NOW,
            requested_history=10,
            history_complete=True,
        )
        for i in range(2)
    ]
    service_wallet = WalletSignals(
        address=SERVICE,
        transactions=[WalletTransaction(signature="service-activity")],
        funding_status="known_service",
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )

    assessments, clusters = Scorer().score(
        [*wallets, service_wallet],
        SignalThresholds(
            fan_threshold=2,
            repeated_behavior_min=2,
            sync_wallet_count=2,
        ),
    )
    assert clusters and set(clusters[0].members) == {wallet.address for wallet in wallets}
    assert all(
        assessment.funding_status == "funded_by_known_service"
        for assessment in assessments[: len(wallets)]
    )
    assert assessments[-1].funding_status == "known_service"
    assert assessments[-1].risk_level == "unknown"
    for assessment in assessments[: len(wallets)]:
        factor_names = {factor.name for factor in assessment.factors}
        assert "synchronized_activity" in factor_names
        assert "repeated_identical_behavior" in factor_names
        assert "shared_funding_source" in factor_names
        assert "fan_in_out" not in factor_names
        repeated = next(
            factor for factor in assessment.factors if factor.name == "repeated_identical_behavior"
        )
        assert "pattern_type:program_sequence" in repeated.evidence
        assert "pattern_type:amounts" not in repeated.evidence
        shared = next(
            factor for factor in assessment.factors if factor.name == "shared_funding_source"
        )
        assert f"wallet:{other_shared_source}" in shared.evidence
        assert f"wallet:{SERVICE}" not in shared.evidence


def test_three_service_funded_wallets_in_same_block_score_activity_and_unrelated_transfers():
    sender, recipient_a, recipient_b = SCREENED_WALLETS[:3]
    wallets = [
        WalletSignals(
            address=address,
            transactions=[
                WalletTransaction(
                    signature=f"activity-{index}",
                    block_index=4242,
                    program_ids=["application-program"],
                    transfers=[
                        Transfer(
                            source=SERVICE,
                            destination=address,
                            amount=2_000_000,
                            signature=f"service-fund-{index}",
                            block_time=NOW,
                        ),
                        *(
                            [
                                Transfer(
                                    source=sender,
                                    destination=recipient_a,
                                    amount=2_000_000,
                                    signature="unrelated-a",
                                    block_time=NOW,
                                ),
                                Transfer(
                                    source=sender,
                                    destination=recipient_b,
                                    amount=2_000_001,
                                    signature="unrelated-b",
                                    block_time=NOW,
                                ),
                            ]
                            if address == sender
                            else []
                        ),
                    ],
                )
            ],
            funding_status="funded_by_known_service",
            funding_source=SERVICE,
            funding_transfer_signature=f"service-fund-{index}",
            funding_amount_lamports=2_000_000,
            funding_first_seen_at=NOW,
            fetched_at=NOW,
            requested_history=10,
            history_complete=True,
        )
        for index, address in enumerate((sender, recipient_a, recipient_b))
    ]

    service_wallet = WalletSignals(
        address=SERVICE,
        transactions=[WalletTransaction(signature="service-activity")],
        funding_status="known_service",
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )
    assessments, clusters = Scorer().score(
        [*wallets, service_wallet], SignalThresholds(fan_threshold=2)
    )
    for assessment in assessments:
        if assessment.address == SERVICE:
            continue
        factor_names = {factor.name for factor in assessment.factors}
        assert "synchronized_activity" in factor_names
        assert "repeated_identical_behavior" in factor_names
    fan_factor = next(
        factor
        for assessment in assessments
        for factor in assessment.factors
        if factor.name == "fan_in_out"
    )
    assert "tx:unrelated-a" in fan_factor.evidence
    assert "tx:unrelated-b" in fan_factor.evidence
    assert f"wallet:{SERVICE}" not in fan_factor.evidence
    assert clusters and set(clusters[0].members) == {sender, recipient_a, recipient_b}


def test_capped_history_never_promotes_oldest_observed_incoming_transfer():
    async def load(address):
        return FundingHistory(
            [incoming(address, FUNDER, "oldest-observed")],
            complete=False,
            reason="history_cap",
        )

    resolution = asyncio.run(FundingResolver().resolve(WALLET, load))
    assert resolution.status == "unresolved"
    assert resolution.reason == "history_cap"
    assert resolution.source is None
    assert resolution.path == ()


def test_capped_observed_transfers_are_not_used_as_first_funding_evidence():
    wallets = [
        WalletSignals(
            address=f"wallet-{i}",
            transactions=[incoming(f"wallet-{i}", "oldest-observed-funder", f"fund-{i}")],
            funding_status="unresolved",
            funding_reason="history_cap",
            fetched_at=NOW,
            requested_history=10,
            history_complete=False,
        )
        for i in range(2)
    ]

    assessments, clusters = Scorer().score(wallets, SignalThresholds())
    assert not clusters
    assert all(
        "shared_funding_source" not in {factor.name for factor in assessment.factors}
        for assessment in assessments
    )


def test_unresolved_funding_does_not_become_a_low_risk_classification():
    wallet = WalletSignals(
        address=SCREENED_WALLETS[0],
        transactions=[WalletTransaction(signature="one-observed-transaction")],
        funding_status="unresolved",
        funding_reason="history_cap",
        fetched_at=NOW,
        requested_history=10,
        history_complete=False,
    )

    assessments, _ = Scorer().score([wallet], SignalThresholds())
    assert assessments[0].risk_level == "unknown"


def test_shared_two_hop_unlabelled_funder_is_scored_with_paths():
    wallet_a, wallet_b = SCREENED_WALLETS[:2]
    funder_a, funder_b = SCREENED_WALLETS[2:4]
    operator = SCREENED_WALLETS[4]
    left = WalletSignals(
        address=wallet_a,
        transactions=[incoming(wallet_a, funder_a, "fund-a")],
        funding_status="resolved",
        funding_path=[wallet_a, funder_a, operator],
        funding_source=funder_a,
        funding_amount_lamports=2_000_000,
        funding_first_seen_at=NOW,
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )
    right = WalletSignals(
        address=wallet_b,
        transactions=[incoming(wallet_b, funder_b, "fund-b")],
        funding_status="resolved",
        funding_path=[wallet_b, funder_b, operator],
        funding_source=funder_b,
        funding_amount_lamports=2_000_000,
        funding_first_seen_at=NOW,
        fetched_at=NOW,
        requested_history=10,
        history_complete=True,
    )

    assessments, clusters = Scorer().score([left, right], SignalThresholds())
    shared = [factor for assessment in assessments for factor in assessment.factors]
    assert any(f"wallet:{operator}" in factor.evidence for factor in shared)
    assert any(
        any(item.startswith("funding-path:") for item in factor.evidence)
        for factor in shared
    )
    assert clusters and set(clusters[0].members) == {wallet_a, wallet_b}


def test_operator_remains_shared_funder_even_when_its_own_funding_is_exchange_labeled():
    async def run():
        labels = {
            SERVICE: ServiceLabel(
                "Example Exchange", "https://example.invalid", "2026-12-01"
            )
        }
        histories = {
            address: FundingHistory(
                [incoming(address, OPERATOR, f"fund-{i}")], complete=True
            )
            for i, address in enumerate(SCREENED_WALLETS)
        }
        histories[OPERATOR] = FundingHistory(
            [incoming(OPERATOR, SERVICE, "operator-fund")], complete=True
        )

        async def load(address):
            return histories[address]

        resolver = FundingResolver(labels)
        resolutions = await asyncio.gather(
            *(resolver.resolve(address, load) for address in SCREENED_WALLETS)
        )
        return [
            WalletSignals(
                address=address,
                transactions=[incoming(address, OPERATOR, f"fund-{i}")],
                funding_status=resolution.status,
                funding_path=list(resolution.path),
                funding_source=resolution.source,
                funding_amount_lamports=resolution.amount_lamports,
                funding_first_seen_at=resolution.first_seen_at,
                fetched_at=NOW,
                requested_history=10,
                history_complete=True,
            )
            for i, (address, resolution) in enumerate(
                zip(SCREENED_WALLETS, resolutions, strict=True)
            )
        ]

    wallets = asyncio.run(run())
    assessments, clusters = Scorer().score(wallets, SignalThresholds())
    assert all(wallet.funding_path[-1] == OPERATOR for wallet in wallets)
    assert len(clusters) == 1
    assert all(
        "shared_funding_source" in {factor.name for factor in assessment.factors}
        for assessment in assessments
    )


def test_streamflow_escrow_transfers_do_not_form_sybil_evidence():
    wallets = [
        WalletSignals(
            address=f"wallet-{i}",
            transactions=[
                WalletTransaction(
                    signature=f"escrow-{i}",
                    block_index=i,
                    program_ids=[STREAMFLOW_PROGRAM],
                    transfers=[
                        Transfer(
                            source="shared-escrow",
                            destination=f"wallet-{i}",
                            amount=3_000_000,
                            signature=f"escrow-{i}",
                            block_time=NOW,
                        )
                    ],
                )
            ],
            fetched_at=NOW,
            requested_history=10,
            history_complete=True,
        )
        for i in range(3)
    ]

    assessments, clusters = Scorer().score(wallets, SignalThresholds())
    assert not clusters
    assert all(
        "shared_funding_source" not in {factor.name for factor in assessment.factors}
        for assessment in assessments
    )


def test_off_curve_wallet_is_marked_not_user_wallet_without_loading_history():
    calls = []

    async def load(address):
        calls.append(address)
        return FundingHistory([], complete=True)

    off_curve = "JEKNVnkbo3jma5nREBBJCDoXFVeKkD56V3xKrvRmWxFG"
    resolution = asyncio.run(FundingResolver().resolve(off_curve, load))
    assert resolution.not_user_wallet is True
    assert resolution.reason == "unsupported"
    assert calls == []


def test_off_curve_pda_is_not_scored_as_a_shared_user_wallet_funder():
    pda = "JEKNVnkbo3jma5nREBBJCDoXFVeKkD56V3xKrvRmWxFG"
    wallets = [
        WalletSignals(
            address=address,
            transactions=[incoming(address, pda, f"pda-fund-{index}")],
            funding_status="resolved",
            funding_source=pda,
            funding_path=[address, pda],
            funding_amount_lamports=2_000_000,
            funding_first_seen_at=NOW,
            fetched_at=NOW,
            requested_history=10,
            history_complete=True,
        )
        for index, address in enumerate(SCREENED_WALLETS[:2])
    ]

    assessments, clusters = Scorer().score(wallets, SignalThresholds())
    assert not clusters
    assert all(
        "shared_funding_source" not in {factor.name for factor in assessment.factors}
        for assessment in assessments
    )
