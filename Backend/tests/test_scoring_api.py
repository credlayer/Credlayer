"""Unit tests for scoring schemas and logic."""

import unittest
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi import HTTPException

from credlayer.api.envelope import error_envelope, ok, paginated
from credlayer.api.v1.scores import WalletScorer, issue_attestation, score_wallet
from credlayer.schemas.common import CamelModel, Pagination
from credlayer.services.features import fit_feature_contract, validate_feature_values
from credlayer.services.label_integrity import LabelState, WalletLabel, validate_dataset_labels
from credlayer.services.sybil import (
    FundingEdge,
    connected_wallet_clusters,
    detect_shared_funders,
    is_solana_wallet_address,
)


class TestEnvelopeAndSchemas(unittest.TestCase):
    def test_camel_model_serialization(self):
        class SampleModel(CamelModel):
            trust_score: int
            risk_level: str
            fraud_probability: float

        obj = SampleModel(trust_score=850, risk_level="minimal", fraud_probability=0.15)
        dumped = obj.model_dump(by_alias=True)
        self.assertIn("trustScore", dumped)
        self.assertIn("riskLevel", dumped)
        self.assertIn("fraudProbability", dumped)
        self.assertEqual(dumped["trustScore"], 850)

    def test_ok_envelope(self):
        env = ok(data={"status": "scored"}, message="Wallet analyzed")
        self.assertTrue(env.success)
        self.assertEqual(env.data, {"status": "scored"})
        self.assertEqual(env.message, "Wallet analyzed")
        self.assertTrue(env.timestamp.endswith("Z"))

    def test_paginated_envelope(self):
        pagination = Pagination(
            page=1,
            limit=10,
            total=50,
            total_pages=5,
            has_next=True,
            has_prev=False,
        )
        env = paginated(items=[{"id": 1}], pagination=pagination)
        self.assertTrue(env.success)
        self.assertEqual(len(env.data), 1)
        self.assertEqual(env.pagination.total_pages, 5)

    def test_error_envelope(self):
        err = error_envelope(
            code="NOT_FOUND",
            message="Wallet address not recognized",
            status_code=404,
            details={"address": "0x123"},
        )
        self.assertFalse(err.success)
        self.assertEqual(err.error.code, "NOT_FOUND")
        self.assertEqual(err.error.status_code, 404)


class TestScoringLevels(unittest.TestCase):
    def test_score_mapping_logic(self):
        # Test trust score and risk level mapping heuristics
        def get_trust_level(score: int) -> str:
            if score <= 250:
                return "critical"
            elif score <= 500:
                return "low"
            elif score <= 750:
                return "medium"
            return "high"

        def get_risk_level(trust_level: str) -> str:
            inverse_map = {
                "critical": "high",
                "low": "medium",
                "medium": "low",
                "high": "minimal",
            }
            return inverse_map.get(trust_level, "unknown")

        self.assertEqual(get_trust_level(100), "critical")
        self.assertEqual(get_risk_level("critical"), "high")

        self.assertEqual(get_trust_level(842), "high")
        self.assertEqual(get_risk_level("high"), "minimal")

        self.assertEqual(get_trust_level(600), "medium")
        self.assertEqual(get_risk_level("medium"), "low")


class TestProductionScoringFlow(unittest.IsolatedAsyncioTestCase):
    async def test_missing_ml_url_fails_closed(self):
        scorer = WalletScorer()
        scorer.settings = SimpleNamespace(ml_service_url=None)

        with self.assertRaises(HTTPException) as error:
            await scorer.score_address("11111111111111111111111111111111")

        self.assertEqual(error.exception.status_code, 503)

    async def test_attestation_issuance_fails_closed_until_validation(self):
        address = "11111111111111111111111111111111"
        scorer = SimpleNamespace(
            settings=SimpleNamespace(relayer_url="https://relayer.example"),
            score_address=AsyncMock(),
        )
        with self.assertRaises(HTTPException) as error:
            await issue_attestation(address, scorer, _api_key=None)
        self.assertEqual(error.exception.status_code, 503)
        scorer.score_address.assert_not_awaited()

    async def test_score_read_has_no_side_effects(self):
        address = "11111111111111111111111111111111"
        score = {
            "address": address,
            "trust_score": 731,
            "trust_level": "medium",
            "risk_level": "low",
            "confidence": 0.8,
            "fraud_probability": 0.2,
            "network": "solana",
            "explanation": "Model-derived score",
        }
        scorer = SimpleNamespace(
            settings=SimpleNamespace(relayer_url="https://relayer.example"),
            score_address=AsyncMock(return_value=score),
        )

        response = await score_wallet(address, scorer)

        self.assertEqual(response.data.trust_score, 731)
        self.assertEqual(response.data.risk_level, "low")
        scorer.score_address.assert_awaited_once_with(address)

    async def test_attestation_failure_returns_specific_error(self):
        address = "11111111111111111111111111111111"
        scorer = SimpleNamespace(
            settings=SimpleNamespace(relayer_url="https://relayer.example"),
            score_address=AsyncMock(),
        )
        with self.assertRaises(HTTPException) as error:
            await issue_attestation(address, scorer)
        self.assertEqual(error.exception.status_code, 503)
        self.assertIn("reviewed", str(error.exception.detail))


class TestSybilFoundation(unittest.TestCase):
    def test_feature_contract_rejects_order_and_dimension_drift(self):
        parameters = fit_feature_contract()
        values = {
            "funding_source_count": 2,
            "shared_funding_source_count": 1,
            "timing_similarity_count": 0,
            "repeated_pattern_count": 1,
        }
        self.assertEqual(len(validate_feature_values(values, parameters=parameters)), 4)
        with self.assertRaises(ValueError):
            validate_feature_values(
                {
                    "repeated_pattern_count": 1,
                    "timing_similarity_count": 0,
                    "shared_funding_source_count": 1,
                    "funding_source_count": 2,
                },
                parameters=parameters,
            )

    def test_wallet_address_validation_rejects_mints_and_invalid_text(self):
        self.assertTrue(is_solana_wallet_address("11111111111111111111111111111111"))
        self.assertFalse(is_solana_wallet_address("0x123"))
        mint = WalletLabel(
            "So11111111111111111111111111111111111111112",
            LabelState.LEGITIMATE,
            "review",
            "https://review.example",
            "2026-01-01",
            account_type="mint",
        )
        _, rejected = validate_dataset_labels([mint])
        self.assertEqual(rejected[0]["reason"], "not_a_wallet_account")

    def test_dataset_label_requires_documented_review(self):
        address = "11111111111111111111111111111111"
        undocumented = WalletLabel(address, LabelState.SUSPICIOUS, "dataset")
        reviewed = WalletLabel(
            address,
            LabelState.SUSPICIOUS,
            "independent_launch_review",
            evidence_uri="https://review.example/case-1",
            reviewed_at="2026-12-01T00:00:00Z",
        )
        accepted, rejected = validate_dataset_labels([undocumented, reviewed])
        self.assertEqual(accepted, [reviewed])
        self.assertEqual(rejected[0]["reason"], "missing_documented_review")

    def test_unknown_label_is_never_promoted_to_legitimate(self):
        address = "11111111111111111111111111111111"
        _, rejected = validate_dataset_labels(
            [
                WalletLabel(
                    address, LabelState.UNKNOWN, "dataset", "https://example/review", "2026-01-01"
                )
            ]
        )
        self.assertEqual(rejected[0]["reason"], "label_unknown")

    def test_shared_funding_requires_multiple_sources_and_builds_cluster(self):
        now = datetime.now(UTC)
        wallet_a = "11111111111111111111111111111111"
        wallet_b = "11111111111111111111111111111112"
        edges = [
            FundingEdge("11111111111111111111111111111113", wallet_a, "sig-a-1", 10, now),
            FundingEdge("11111111111111111111111111111114", wallet_a, "sig-a-2", 10, now),
            FundingEdge("11111111111111111111111111111113", wallet_b, "sig-b-1", 10, now),
            FundingEdge("11111111111111111111111111111114", wallet_b, "sig-b-2", 10, now),
        ]
        evidence = detect_shared_funders(edges)
        self.assertEqual(len(evidence), 1)
        clusters = connected_wallet_clusters(evidence)
        self.assertEqual(clusters, [[wallet_a, wallet_b]])

    def test_single_shared_signal_is_not_declared_same_person(self):
        now = datetime.now(UTC)
        wallet_a = "11111111111111111111111111111111"
        wallet_b = "22222222222222222222222222222222"
        evidence = detect_shared_funders(
            [
                FundingEdge("33333333333333333333333333333333", wallet_a, "sig-a", 10, now),
                FundingEdge("33333333333333333333333333333333", wallet_b, "sig-b", 10, now),
            ],
            minimum_shared_sources=2,
        )
        self.assertEqual(evidence, [])


if __name__ == "__main__":
    unittest.main()
