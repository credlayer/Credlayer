from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime, timedelta
from itertools import combinations

from credlayer.sybil.funding import STREAMFLOW_PROGRAM_ID, is_ed25519_address
from credlayer.sybil.models import (
    EvidenceFactor,
    ScreeningCluster,
    SignalThresholds,
    Transfer,
    WalletAssessment,
    WalletSignals,
    WalletTransaction,
)

_GENERIC_PROGRAM_IDS = {
    "ComputeBudget111111111111111111111111111111",
    "11111111111111111111111111111111",
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
    "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
    "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
    "JUP4Fb2cqiRUcaTHdrPC8h2gNsA2ETXiPDD33WcGuJB",
}


def _utc(value: datetime | None) -> datetime:
    if value is None:
        raise ValueError("Funding transfer timestamp is required.")
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


class Scorer:
    """Rule-based scorer that accepts only provider-neutral WalletSignals."""

    def score(
        self, wallets: list[WalletSignals], thresholds: SignalThresholds
    ) -> tuple[list[WalletAssessment], list[ScreeningCluster]]:
        thresholds.validate_weights()
        factors_by_wallet: dict[str, list[EvidenceFactor]] = {w.address: [] for w in wallets}
        cluster_edges: dict[tuple[str, str], list[EvidenceFactor]] = defaultdict(list)
        self._shared_funding(wallets, thresholds, factors_by_wallet, cluster_edges)
        synchronized_programs = self._synchronized(
            wallets, thresholds, factors_by_wallet, cluster_edges
        )
        self._freshness(wallets, thresholds, factors_by_wallet)
        self._repeated(
            wallets,
            thresholds,
            factors_by_wallet,
            cluster_edges,
            synchronized_programs,
        )
        self._fan_patterns(wallets, thresholds, factors_by_wallet, cluster_edges)
        self._history(wallets, thresholds, factors_by_wallet)

        assessments: list[WalletAssessment] = []
        for signals in wallets:
            factors = factors_by_wallet[signals.address]
            score = min(100.0, sum(f.weight for f in factors))
            coverage = self._coverage(signals)
            has_transactions = bool(self._usable_transactions(signals))
            unresolved_without_strong_evidence = (
                signals.funding_status == "unresolved" and score < thresholds.medium_risk_threshold
            )
            has_synchronized_activity = any(
                factor.name == "synchronized_activity" for factor in factors
            )
            has_independent_signal = any(
                factor.name not in {"synchronized_activity", "very_little_history"}
                for factor in factors
            )
            synchronized_evidence_is_corroborated = (
                not has_synchronized_activity or has_independent_signal
            )
            level = (
                "unknown"
                if not has_transactions or unresolved_without_strong_evidence
                else "high"
                if score >= thresholds.high_risk_threshold and synchronized_evidence_is_corroborated
                else "medium"
                if (
                    score >= thresholds.medium_risk_threshold
                    and synchronized_evidence_is_corroborated
                )
                else "low"
            )
            limitations = list(signals.limitations)
            if not signals.history_complete:
                limitations.append("Complete historical coverage could not be verified.")
            assessments.append(
                WalletAssessment(
                    address=signals.address,
                    risk_level=level,
                    funding_status=signals.funding_status or "unresolved",
                    funding_reason=signals.funding_reason,
                    funding_source=signals.funding_source,
                    funding_path=signals.funding_path,
                    not_user_wallet=signals.not_user_wallet,
                    risk_score=round(score, 2) if coverage > 0 and has_transactions else None,
                    factors=factors if has_transactions else [],
                    confidence=(
                        round(coverage * min(1.0, len(self._usable_transactions(signals)) / 10), 3)
                        if has_transactions
                        else 0
                    ),
                    data_coverage=round(coverage, 3),
                    limitations=list(dict.fromkeys(limitations)),
                )
            )
        clusters = self._build_clusters(wallets, cluster_edges)
        return assessments, clusters

    @staticmethod
    def _weight(t: SignalThresholds, name: str) -> float:
        return t.weights.get(name, 0.0)

    def _shared_funding(self, wallets, t, factors, edges) -> None:
        groups: dict[str, dict[str, list[Transfer]]] = defaultdict(lambda: defaultdict(list))
        wallet_by_address = {wallet.address: wallet for wallet in wallets}
        for wallet in wallets:
            for tx in self._usable_transactions(wallet):
                for transfer in self._usable_transfers(wallet, tx):
                    if (
                        transfer.destination == wallet.address
                        and (
                            wallet.funding_status is None
                            or wallet.funding_status == "funded_by_known_service"
                            or (
                                wallet.funding_status == "resolved"
                                and transfer.source == wallet.funding_source
                                and is_ed25519_address(transfer.source)
                            )
                        )
                        and transfer.block_time
                        and transfer.amount >= t.min_funding_lamports
                    ):
                        groups[transfer.source][wallet.address].append(transfer)
            if (
                wallet.funding_status == "resolved"
                and wallet.funding_first_seen_at
                and wallet.funding_amount_lamports is not None
                and wallet.funding_amount_lamports >= t.min_funding_lamports
            ):
                for source in wallet.funding_path[1:3]:
                    if not is_ed25519_address(source):
                        continue
                    groups[source][wallet.address].append(
                        Transfer(
                            source=source,
                            destination=wallet.address,
                            amount=wallet.funding_amount_lamports,
                            signature=next(
                                (
                                    transfer.signature
                                    for tx in self._usable_transactions(wallet)
                                    for transfer in tx.transfers
                                    if transfer.destination == wallet.address
                                ),
                                f"funding-path-{wallet.address}",
                            ),
                            block_time=wallet.funding_first_seen_at,
                        )
                    )

        window = timedelta(seconds=t.funding_window_seconds)
        for source, wallet_transfers in groups.items():
            matches: dict[tuple[str, str], tuple[Transfer, Transfer]] = {}
            for left, right in combinations(sorted(wallet_transfers), 2):
                left_txs = sorted(
                    wallet_transfers[left], key=lambda transfer: _utc(transfer.block_time)
                )
                right_txs = sorted(
                    wallet_transfers[right], key=lambda transfer: _utc(transfer.block_time)
                )
                i = j = 0
                match = None
                while i < len(left_txs) and j < len(right_txs):
                    left_time = _utc(left_txs[i].block_time)
                    right_time = _utc(right_txs[j].block_time)
                    if abs(left_time - right_time) <= window:
                        match = (left_txs[i], right_txs[j])
                        break
                    if left_time < right_time:
                        i += 1
                    else:
                        j += 1
                if match is not None:
                    matches[(left, right)] = match
            if not matches:
                continue
            members = {address for pair in matches for address in pair}
            match_signatures = list(
                dict.fromkeys(transfer.signature for pair in matches.values() for transfer in pair)
            )
            factor = EvidenceFactor(
                name="shared_funding_source",
                description=(
                    "Multiple screened wallets received funds from the same address within "
                    "the configured funding window."
                ),
                weight=self._weight(t, "shared_funding_source"),
                evidence=[
                    f"wallet:{source}",
                    *(f"wallet:{address}" for address in sorted(members)),
                    *(f"tx:{signature}" for signature in match_signatures),
                    *(
                        f"funding-path:{address}<-{'<-'.join(wallet_by_address[address].funding_path[1:])}"
                        for address in sorted(members)
                        if wallet_by_address[address].funding_path
                    ),
                ],
            )
            for address in members:
                factors[address].append(factor)
            for pair in matches:
                self._connect(set(pair), factor, edges)

    def _synchronized(self, wallets, t, factors, edges) -> set[tuple[str, ...]]:
        timed_activity: dict[tuple[str, ...], list[tuple[datetime, str, str]]] = defaultdict(list)
        slotted_activity: dict[tuple[tuple[str, ...], int], list[tuple[str, str]]] = defaultdict(
            list
        )
        for wallet in wallets:
            for tx in self._usable_transactions(wallet):
                programs = tuple(tx.program_ids)
                if not programs or all(program in _GENERIC_PROGRAM_IDS for program in programs):
                    continue
                if tx.block_time is not None:
                    timed_activity[programs].append(
                        (_utc(tx.block_time), wallet.address, tx.signature)
                    )
                elif tx.block_index is not None:
                    slotted_activity[(programs, tx.block_index)].append(
                        (wallet.address, tx.signature)
                    )

        matched_groups: list[tuple[set[str], list[str]]] = []
        matched_programs: set[tuple[str, ...]] = set()
        window = timedelta(seconds=t.sync_window_seconds)
        for programs, activity in timed_activity.items():
            activity.sort(key=lambda event: event[0])
            left = 0
            for right, (event_time, _, _) in enumerate(activity):
                while event_time - activity[left][0] > window:
                    left += 1
                window_activity = activity[left : right + 1]
                members = {address for _, address, _ in window_activity}
                if len(members) >= t.sync_wallet_count:
                    matched_programs.add(programs)
                    signatures = list(
                        dict.fromkeys(signature for _, _, signature in window_activity)
                    )
                    matched_groups.append((members, signatures))

        for (programs, _), activity in slotted_activity.items():
            members = {address for address, _ in activity}
            if len(members) >= t.sync_wallet_count:
                matched_programs.add(programs)
                signatures = list(dict.fromkeys(signature for _, signature in activity))
                matched_groups.append((members, signatures))

        # Merge overlapping qualifying activity groups so a wallet receives only one factor,
        # while wallets in separate campaigns remain separate screening clusters.
        neighbors: dict[str, set[str]] = defaultdict(set)
        for members, _ in matched_groups:
            for left, right in combinations(sorted(members), 2):
                neighbors[left].add(right)
                neighbors[right].add(left)

        visited: set[str] = set()
        for address in sorted(neighbors):
            if address in visited:
                continue
            component: set[str] = set()
            pending = [address]
            while pending:
                member = pending.pop()
                if member in visited:
                    continue
                visited.add(member)
                component.add(member)
                pending.extend(neighbors[member] - visited)

            component_signatures = list(
                dict.fromkeys(
                    signature
                    for members, signatures in matched_groups
                    if members.intersection(component)
                    for signature in signatures
                )
            )
            factor = EvidenceFactor(
                name="synchronized_activity",
                description=(
                    "Several screened wallets used the same non-generic program list within the "
                    "configured short time window or slot."
                ),
                weight=self._weight(t, "synchronized_activity"),
                evidence=[
                    *(f"wallet:{member}" for member in sorted(component)),
                    *(f"tx:{signature}" for signature in component_signatures),
                ],
            )
            for member in component:
                factors[member].append(factor)
            self._connect(component, factor, edges)
        return matched_programs

    def _freshness(self, wallets, t, factors) -> None:
        campaign = t.campaign_started_at
        if campaign is not None and campaign.tzinfo is None:
            campaign = campaign.replace(tzinfo=UTC)
        for wallet in wallets:
            if not self._usable_transactions(wallet):
                continue
            first = wallet.first_seen_at
            if not first:
                continue
            if first.tzinfo is None:
                first = first.replace(tzinfo=UTC)
            if (
                campaign is not None
                and abs((first - campaign).total_seconds()) <= t.freshness_window_seconds
            ):
                factors[wallet.address].append(
                    EvidenceFactor(
                        name="fresh_wallet",
                        description=(
                            "The wallet's earliest observed activity is close to the campaign "
                            "start; this is not proof of account creation time."
                        ),
                        weight=self._weight(t, "fresh_wallet"),
                        evidence=[f"wallet:{wallet.address}"],
                    )
                )

    def _repeated(self, wallets, t, factors, edges, synchronized_programs) -> None:
        groups: dict[str, dict[tuple[str, ...], set[str]]] = defaultdict(lambda: defaultdict(set))
        txs: dict[tuple[str, ...], list[str]] = defaultdict(list)
        for wallet in wallets:
            for tx in self._usable_transactions(wallet):
                patterns = []
                if (
                    tx.program_ids
                    and not all(program_id in _GENERIC_PROGRAM_IDS for program_id in tx.program_ids)
                    and (
                        tuple(tx.program_ids) not in synchronized_programs
                        or wallet.funding_status == "funded_by_known_service"
                    )
                ):
                    patterns.append(("program_sequence", *tx.program_ids))
                amounts = (
                    [transfer.amount for transfer in self._usable_transfers(wallet, tx)]
                    if wallet.funding_status is not None
                    else tx.amounts
                )
                qualifying_amounts = [
                    amount for amount in amounts if amount >= t.min_funding_lamports
                ]
                if qualifying_amounts:
                    patterns.append(("amounts", *(str(amount) for amount in qualifying_amounts)))
                for pattern in patterns:
                    pattern_type = pattern[0]
                    groups[pattern_type][pattern].add(wallet.address)
                    txs[pattern].append(tx.signature)
        for pattern_type, patterns in groups.items():
            repeated_patterns = [
                (pattern, members)
                for pattern, members in patterns.items()
                if len(members) >= t.repeated_behavior_min
            ]
            if not repeated_patterns:
                continue
            members = set().union(*(pattern_members for _, pattern_members in repeated_patterns))
            signatures = list(
                dict.fromkeys(
                    signature for pattern, _ in repeated_patterns for signature in txs[pattern]
                )
            )
            factor = EvidenceFactor(
                name="repeated_identical_behavior",
                description=(
                    "The same screened wallets share a repeated observed program sequence or "
                    "transaction amount pattern."
                ),
                weight=self._weight(t, "repeated_identical_behavior"),
                evidence=[
                    f"pattern_type:{pattern_type}",
                    *(f"wallet:{address}" for address in sorted(members)),
                    *(f"tx:{signature}" for signature in signatures),
                ],
            )
            for address in members:
                factors[address].append(factor)
            for _, pattern_members in repeated_patterns:
                self._connect(pattern_members, factor, edges)

    def _fan_patterns(self, wallets, t, factors, edges) -> None:
        by_source: dict[str, set[str]] = defaultdict(set)
        by_dest: dict[str, set[str]] = defaultdict(set)
        signatures: dict[str, list[str]] = defaultdict(list)
        cohort = {w.address for w in wallets}
        for wallet in wallets:
            for tx in self._usable_transactions(wallet):
                for transfer in self._usable_transfers(wallet, tx):
                    if transfer.amount < t.min_funding_lamports:
                        continue
                    if transfer.source in cohort:
                        by_source[transfer.source].add(transfer.destination)
                        signatures[transfer.source].append(transfer.signature)
                    if transfer.destination in cohort:
                        by_dest[transfer.destination].add(transfer.source)
                        signatures[transfer.destination].append(transfer.signature)
        patterns = [(member, counterparts, "out") for member, counterparts in by_source.items()]
        patterns.extend((member, counterparts, "in") for member, counterparts in by_dest.items())
        for member, counterparts, direction in patterns:
            if len(counterparts) < t.fan_threshold:
                continue
            related = {member} | (counterparts & cohort)
            factor = EvidenceFactor(
                name="fan_in_out",
                description=(
                    f"Observed transfers show a fan-{direction} pattern involving multiple "
                    "counterparties."
                ),
                weight=self._weight(t, "fan_in_out"),
                evidence=[f"wallet:{x}" for x in sorted({member, *counterparts})]
                + [f"tx:{s}" for s in signatures[member]],
            )
            for address in related & cohort:
                factors[address].append(factor)
            if len(related & cohort) > 1:
                self._connect(related & cohort, factor, edges)

    def _history(self, wallets, t, factors) -> None:
        for wallet in wallets:
            transactions = self._usable_transactions(wallet)
            if transactions and len(transactions) <= t.low_history_transactions:
                factors[wallet.address].append(
                    EvidenceFactor(
                        name="very_little_history",
                        description=(
                            "Few transactions were available in the queried history; limited "
                            "history reduces confidence and is not independent proof of Sybil "
                            "activity."
                        ),
                        weight=self._weight(t, "very_little_history"),
                        evidence=[
                            f"wallet:{wallet.address}",
                            *(f"tx:{tx.signature}" for tx in transactions),
                        ],
                    )
                )

    @staticmethod
    def _coverage(wallet: WalletSignals) -> float:
        if not Scorer._usable_transactions(wallet):
            return 0.0
        if wallet.requested_history <= 0:
            return 0.0
        if wallet.history_complete:
            return 1.0
        observed = (
            wallet.observed_history_count
            if wallet.observed_history_count is not None
            else len(wallet.transactions)
        )
        return min(0.9, observed / wallet.requested_history)

    @staticmethod
    def _usable_transactions(wallet: WalletSignals) -> list:
        # A service-funded account is still a user wallet; only labeled services are excluded.
        if wallet.funding_status == "known_service" or wallet.not_user_wallet:
            return []
        return [
            transaction
            for transaction in wallet.transactions
            if STREAMFLOW_PROGRAM_ID not in transaction.program_ids
        ]

    @staticmethod
    def _usable_transfers(wallet: WalletSignals, transaction: WalletTransaction) -> list[Transfer]:
        if wallet.funding_status is None:
            return transaction.transfers
        return [
            transfer
            for transfer in transaction.transfers
            if is_ed25519_address(transfer.source)
            and is_ed25519_address(transfer.destination)
            and not (
                wallet.funding_status == "funded_by_known_service"
                and transfer.signature == wallet.funding_transfer_signature
                and transfer.source == wallet.funding_source
                and transfer.destination == wallet.address
                and transfer.amount == wallet.funding_amount_lamports
            )
        ]

    @staticmethod
    def _connect(members, factor, edges) -> None:
        for left, right in combinations(sorted(members), 2):
            edges[(left, right)].append(factor)

    @staticmethod
    def _build_clusters(wallets, edges) -> list[ScreeningCluster]:
        parents = {w.address: w.address for w in wallets}

        def root(a: str) -> str:
            while parents[a] != a:
                parents[a] = parents[parents[a]]
                a = parents[a]
            return a

        for left, right in edges:
            parents[root(left)] = root(right)
        groups: dict[str, set[str]] = defaultdict(set)
        for address in parents:
            groups[root(address)].add(address)
        clusters = []
        for members in groups.values():
            if len(members) < 2:
                continue
            related_factors = [
                factor
                for (a, b), fs in edges.items()
                if a in members and b in members
                for factor in fs
            ]
            unique = {(f.name, tuple(f.evidence)): f for f in related_factors}
            shared = list(unique.values())
            evidence = list(dict.fromkeys(ref for factor in shared for ref in factor.evidence))
            clusters.append(
                ScreeningCluster(members=sorted(members), shared_signals=shared, evidence=evidence)
            )
        return clusters
