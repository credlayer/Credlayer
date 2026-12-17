from __future__ import annotations

import argparse
import asyncio
import csv
import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path

from credlayer.core.config import Settings
from credlayer.sybil.address import is_solana_address
from credlayer.sybil.models import SignalThresholds
from credlayer.sybil.scorer import Scorer
from credlayer.sybil.solana import SolanaWalletSignalProvider


def classification_metrics(
    predicted: set[str], labels: dict[str, bool]
) -> dict[str, float | int | None]:
    tp = sum(1 for address, positive in labels.items() if positive and address in predicted)
    fp = sum(1 for address, positive in labels.items() if not positive and address in predicted)
    fn = sum(1 for address, positive in labels.items() if positive and address not in predicted)
    tn = sum(1 for address, positive in labels.items() if not positive and address not in predicted)
    return {
        "true_positive": tp,
        "false_positive": fp,
        "false_negative": fn,
        "true_negative": tn,
        "precision": tp / (tp + fp) if tp + fp else None,
        "recall": tp / (tp + fn) if tp + fn else None,
        "false_positive_rate": fp / (fp + tn) if fp + tn else None,
    }


def read_addresses(path: Path) -> list[str]:
    return list(
        dict.fromkeys(
            line.strip()
            for line in path.read_text().splitlines()
            if line.strip() and not line.lstrip().startswith("#")
        )
    )


def read_labels(path: Path | None, positive_label: str) -> dict[str, bool]:
    if path is None:
        return {}
    with path.open(newline="", encoding="utf-8") as source:
        rows = csv.DictReader(source)
        if not rows.fieldnames or not {"address", "label"}.issubset(rows.fieldnames):
            raise ValueError("Labels CSV must contain address,label columns.")
        return {
            row["address"].strip(): row["label"].strip().lower() == positive_label.lower()
            for row in rows
            if row.get("address") and row.get("label")
        }


async def run(args: argparse.Namespace) -> dict:
    settings = Settings()
    if not settings.solana_endpoint:
        raise RuntimeError("Set SOLANA_RPC_URL or HELIUS_API_KEY before benchmarking.")
    addresses = read_addresses(args.wallets)
    if not addresses:
        raise ValueError("Wallet list is empty.")
    if len(addresses) > args.max_wallets:
        raise ValueError(f"Wallet list exceeds the configured cap of {args.max_wallets}.")
    if any(not is_solana_address(address) for address in addresses):
        raise ValueError("Wallet list contains an invalid Solana address.")
    provider = SolanaWalletSignalProvider(settings)
    try:
        results = await asyncio.gather(
            *(provider.fetch(address) for address in addresses), return_exceptions=True
        )
        failure = next((result for result in results if isinstance(result, BaseException)), None)
        if failure is not None:
            raise failure
        signals = results
    finally:
        await provider.close()
    thresholds = (
        SignalThresholds.model_validate_json(args.thresholds.read_text())
        if args.thresholds
        else SignalThresholds()
    )
    assessments, clusters = Scorer().score(signals, thresholds)
    clustered = {member for cluster in clusters for member in cluster.members}
    flagged = {
        assessment.address for assessment in assessments if assessment.risk_level == "high"
    } | clustered
    labels = read_labels(args.labels, args.positive_label)
    address_set = set(addresses)
    scored_labels = {address: label for address, label in labels.items() if address in address_set}
    report = {
        "generated_at": datetime.now(UTC).isoformat(),
        "wallets_scored": len(assessments),
        "clusters_flagged": len(clusters),
        "wallets_flagged": len(flagged),
        "share_wallets_flagged": len(flagged) / len(assessments) if assessments else 0.0,
        "metrics": classification_metrics(flagged, scored_labels) if scored_labels else None,
        "label_source": args.label_source if args.labels else "not supplied",
        "label_quality": args.label_quality
        if args.labels
        else "not assessed (no labels CSV supplied)",
        "label_coverage": {
            "labels_in_csv": len(labels),
            "labels_matched_to_wallet_list": len(scored_labels),
            "labels_outside_wallet_list": len(labels) - len(scored_labels),
        },
        "input_fingerprints": {
            "wallet_list_sha256": hashlib.sha256(args.wallets.read_bytes()).hexdigest(),
            "labels_csv_sha256": (
                hashlib.sha256(args.labels.read_bytes()).hexdigest() if args.labels else None
            ),
        },
        "coverage_gaps": list(
            dict.fromkeys(limit for item in assessments for limit in item.limitations)
        ),
        "configuration": {
            "provider": "Solana JSON-RPC",
            "history_limit": settings.solana_history_limit,
            "cache_enabled": False,
            "flag_rule": "risk_level == high OR membership in a flagged cluster",
            "thresholds": thresholds.model_dump(mode="json"),
        },
        "assessments": [item.model_dump(mode="json", by_alias=True) for item in assessments],
        "clusters": [cluster.model_dump(mode="json", by_alias=True) for cluster in clusters],
    }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run reproducible rule-based Sybil screening over a wallet list."
    )
    parser.add_argument("wallets", type=Path, help="Text file with one wallet address per line")
    parser.add_argument("--labels", type=Path, help="Optional CSV with address,label columns")
    parser.add_argument("--positive-label", default="sybil")
    parser.add_argument("--label-source", default="unspecified")
    parser.add_argument("--label-quality", default="unspecified")
    parser.add_argument("--thresholds", type=Path, help="Optional JSON matching SignalThresholds")
    parser.add_argument("--max-wallets", type=int, default=100)
    parser.add_argument("--output-dir", type=Path, default=Path("benchmarks"))
    args = parser.parse_args()
    report = asyncio.run(run(args))
    args.output_dir.mkdir(parents=True, exist_ok=True)
    output = args.output_dir / f"screening-{datetime.now(UTC).strftime('%Y%m%dT%H%M%SZ')}.json"
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote reproducible screening report: {output}")


if __name__ == "__main__":
    main()
