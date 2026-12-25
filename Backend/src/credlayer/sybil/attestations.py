"""Read-only client for the existing SAS relayer (blockchain/relayer).

Verification (owner, credential, schema, nonce, issuer, expiry, payload) happens in the
relayer; this module never issues attestations and never re-implements verification.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import httpx
import structlog

from credlayer.core.config import Settings
from credlayer.sybil.models import AttestationEvidence

logger = structlog.get_logger(__name__)

RISK_MAP = {"MINIMAL": "low", "LOW": "low", "MEDIUM": "medium", "HIGH": "high"}
_KNOWN_STATUSES = {
    "verified",
    "not_found",
    "expired",
    "invalid_owner",
    "invalid_issuer",
    "invalid_credential",
    "invalid_schema",
    "invalid_nonce",
    "invalid_data",
}


class AttestationUnavailable(Exception):
    """The relayer could not answer (transport error, 5xx, auth or malformed response)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def attestations_configured(settings: Settings) -> bool:
    return bool(settings.relayer_url and settings.relayer_api_key)


class RelayerAttestationClient:
    def __init__(self, settings: Settings) -> None:
        assert settings.relayer_url and settings.relayer_api_key
        self._base = settings.relayer_url.rstrip("/")
        self._key = settings.relayer_api_key.get_secret_value()
        self._timeout = settings.relayer_timeout_seconds
        self._client: httpx.AsyncClient | None = None

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def fetch(self, wallet: str) -> AttestationEvidence:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=self._timeout)
        try:
            response = await self._client.get(
                f"{self._base}/api/v1/attestations/{wallet}",
                headers={"x-relayer-api-key": self._key},
            )
        except httpx.HTTPError as exc:
            raise AttestationUnavailable(type(exc).__name__) from exc
        if response.status_code != 200:
            raise AttestationUnavailable(f"http_{response.status_code}")
        try:
            data = response.json()["data"]
            return _parse(data)
        except (ValueError, KeyError, TypeError) as exc:
            raise AttestationUnavailable("malformed_response") from exc


def _parse(data: dict) -> AttestationEvidence:
    status = data.get("status")
    if status not in _KNOWN_STATUSES:
        raise ValueError("unknown status")
    pda = data.get("attestationPda")
    network = data.get("network")
    is_test_data = bool(
        data.get("isTestData", network in {"devnet", "testnet"} if network else False)
    )
    attestation = data.get("attestation")
    if status != "verified" or not attestation:
        return AttestationEvidence(
            status=status,
            attestation_pda=pda,
            network=network,
            is_test_data=is_test_data,
        )
    risk = attestation["riskLevel"]
    if risk not in RISK_MAP:
        raise ValueError("unknown risk level")
    expiry = int(attestation.get("expiry") or 0)
    return AttestationEvidence(
        status="verified",
        verified=True,
        trust_score=int(attestation["trustScore"]),
        risk_level=risk,
        issuer=attestation.get("issuer"),
        expires_at=datetime.fromtimestamp(expiry, UTC) if expiry else None,
        attestation_pda=pda,
        network=network,
        is_test_data=is_test_data,
    )


async def fetch_attestations(
    client: RelayerAttestationClient, wallets: list[str]
) -> dict[str, AttestationEvidence]:
    """Per-wallet lookups; a failed lookup is recorded as status `unavailable`, never as missing."""
    results = await asyncio.gather(*(client.fetch(w) for w in wallets), return_exceptions=True)
    out: dict[str, AttestationEvidence] = {}
    for wallet, result in zip(wallets, results, strict=True):
        if isinstance(result, AttestationUnavailable):
            logger.error("attestation_lookup_failure", reason=result.reason)
            out[wallet] = AttestationEvidence(status="unavailable")
        elif isinstance(result, BaseException):
            raise result
        else:
            out[wallet] = result
    return out
