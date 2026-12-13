"""Shared versioned feature contract for wallet training and inference."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

FEATURE_SCHEMA_VERSION = "wallet-sybil-v1"
FEATURE_NAMES = (
    "funding_source_count",
    "shared_funding_source_count",
    "timing_similarity_count",
    "repeated_pattern_count",
)


@dataclass(frozen=True)
class FittedFeatureParameters:
    version: str
    feature_names: tuple[str, ...]
    dimensions: int


def validate_feature_values(
    values: Mapping[str, object],
    *,
    parameters: FittedFeatureParameters,
) -> tuple[float, ...]:
    if parameters.version != FEATURE_SCHEMA_VERSION:
        raise ValueError("Feature schema version mismatch.")
    if tuple(values.keys()) != parameters.feature_names:
        raise ValueError("Feature names or ordering mismatch.")
    if len(values) != parameters.dimensions:
        raise ValueError("Feature dimension mismatch.")
    vector: list[float] = []
    for name in parameters.feature_names:
        value = values[name]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f"Feature {name} must be numeric.")
        if value < 0:
            raise ValueError(f"Feature {name} cannot be negative.")
        vector.append(float(value))
    return tuple(vector)


def fit_feature_contract() -> FittedFeatureParameters:
    return FittedFeatureParameters(
        version=FEATURE_SCHEMA_VERSION,
        feature_names=FEATURE_NAMES,
        dimensions=len(FEATURE_NAMES),
    )
