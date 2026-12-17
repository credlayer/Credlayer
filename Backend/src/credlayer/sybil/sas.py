"""Solana Attestation Service (SAS) evidence provider.

Reads SAS accounts over JSON-RPC and verifies them against an explicit operator
trust policy. Attestation evidence is kept separate from transaction-derived
signals. A missing attestation is never evidence of anything.

Account layouts follow solana-foundation/solana-attestation-service
(program/src/state/{credential,schema,attestation}.rs).
"""

from __future__ import annotations

import base64
import hashlib
import json
import struct
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any, Literal

import structlog
from pydantic import Field, ValidationError

from credlayer.schemas.common import CamelModel
from credlayer.sybil.address import BASE58_ALPHABET

logger = structlog.get_logger(__name__)

SAS_PROGRAM_ID = "22zoJMtdu4tQc2PzL74ZUT7FrwgB1Udec8DdW4yw4BdG"
_CREDENTIAL, _SCHEMA, _ATTESTATION = 0, 1, 2
_CLAIMS = ("uniqueness", "reputation", "eligibility")
_MAX_ACCOUNTS_PER_CALL = 100
_CACHE_MAX = 512
_cache: dict[str, tuple[float, AttestationSignals]] = {}

Claim = Literal["uniqueness", "reputation", "eligibility"]
RpcCall = Callable[[str, list[Any]], Awaitable[Any]]


# ---------------------------------------------------------------- base58 / PDA


def b58decode(value: str) -> bytes:
    number = 0
    for char in value:
        number = number * 58 + BASE58_ALPHABET.index(char)
    pad = len(value) - len(value.lstrip("1"))
    body = number.to_bytes((number.bit_length() + 7) // 8, "big") if number else b""
    return b"\x00" * pad + body


def b58encode(raw: bytes) -> str:
    number = int.from_bytes(raw, "big")
    out = ""
    while number:
        number, rem = divmod(number, 58)
        out = BASE58_ALPHABET[rem] + out
    return "1" * (len(raw) - len(raw.lstrip(b"\x00"))) + out


_P = 2**255 - 19
_D = (-121665 * pow(121666, -1, _P)) % _P


def _on_curve(point: bytes) -> bool:
    y = int.from_bytes(point, "little")
    sign = y >> 255
    y &= (1 << 255) - 1
    if y >= _P:
        return False
    y2 = y * y % _P
    x2 = (y2 - 1) * pow(_D * y2 + 1, -1, _P) % _P
    if x2 == 0:
        return sign == 0
    return pow(x2, (_P - 1) // 2, _P) == 1


def find_program_address(seeds: list[bytes], program_id: str) -> str:
    program = b58decode(program_id)
    for bump in range(255, -1, -1):
        digest = hashlib.sha256(
            b"".join(seeds) + bytes([bump]) + program + b"ProgramDerivedAddress"
        )
        candidate = digest.digest()
        if not _on_curve(candidate):
            return b58encode(candidate)
    raise ValueError("No viable program address")


def attestation_address(credential: str, schema: str, nonce: str) -> str:
    return find_program_address(
        [b"attestation", b58decode(credential), b58decode(schema), b58decode(nonce)],
        SAS_PROGRAM_ID,
    )


# ---------------------------------------------------------------- policy models


class SchemaTrust(CamelModel):
    schema_address: str = Field(alias="schema")
    claim: Claim
    field: str
    min_value: float | None = None  # reputation threshold


class IssuerTrust(CamelModel):
    name: str
    credential: str
    authority: str  # pinned: the credential's on-chain authority must equal this
    allowed_signers: list[str] | None = None
    schemas: list[SchemaTrust] = Field(min_length=1)


class TrustPolicy(CamelModel):
    issuers: list[IssuerTrust] = Field(default_factory=list)


def load_policy(raw: str | None) -> TrustPolicy | None:
    """None means SAS is not configured. Raises ValueError for a malformed policy."""
    if not raw or not raw.strip():
        return None
    try:
        policy = TrustPolicy.model_validate(json.loads(raw))
    except (ValueError, ValidationError) as exc:
        raise ValueError("SAS trust policy is malformed") from exc
    return policy if policy.issuers else None


# ---------------------------------------------------------------- result models


class AttestationEvidence(CamelModel):
    """One attestation, with the verification outcome and provenance."""

    claim: Claim
    status: Literal["verified", "expired", "untrusted", "invalid"]
    claim_met: bool | None = None
    value: str | int | float | bool | None = None
    reasons: list[str] = Field(default_factory=list)
    issuer: str
    credential: str
    authority: str | None = None
    signer: str | None = None
    schema_address: str = Field(alias="schema")
    schema_name: str | None = None
    attestation_address: str
    expires_at: datetime | None = None
    observed_at: datetime
    slot: int | None = None


class AttestationSignals(CamelModel):
    address: str
    # checked: the RPC lookup completed; unavailable: it failed; not_configured: no policy.
    status: Literal["checked", "unavailable", "not_configured"]
    evidence: list[AttestationEvidence] = Field(default_factory=list)
    observed_at: datetime
    slot: int | None = None
    limitations: list[str] = Field(default_factory=list)

    @property
    def verified(self) -> list[AttestationEvidence]:
        return [e for e in self.evidence if e.status == "verified"]


# ---------------------------------------------------------------- decoding


class _Reader:
    def __init__(self, data: bytes) -> None:
        self.data, self.pos = data, 0

    def take(self, n: int) -> bytes:
        if n < 0 or self.pos + n > len(self.data):
            raise ValueError("truncated account data")
        chunk = self.data[self.pos : self.pos + n]
        self.pos += n
        return chunk

    def u32(self) -> int:
        return struct.unpack("<I", self.take(4))[0]

    def key(self) -> str:
        return b58encode(self.take(32))

    def blob(self) -> bytes:
        return self.take(self.u32())


def parse_credential(data: bytes) -> dict[str, Any]:
    r = _Reader(data)
    if r.take(1)[0] != _CREDENTIAL:
        raise ValueError("not a credential")
    authority = r.key()
    r.blob()  # name
    signers = [r.key() for _ in range(r.u32())]
    return {"authority": authority, "signers": signers}


def parse_schema(data: bytes) -> dict[str, Any]:
    r = _Reader(data)
    if r.take(1)[0] != _SCHEMA:
        raise ValueError("not a schema")
    credential = r.key()
    name = r.blob().decode("utf-8", "replace")
    r.blob()  # description
    layout = list(r.blob())
    names_raw = _Reader(r.blob())
    names: list[str] = []
    while names_raw.pos < len(names_raw.data):
        names.append(names_raw.blob().decode("utf-8", "replace"))
    paused = r.take(1)[0] == 1
    if len(names) != len(layout):
        raise ValueError("schema field names do not match layout")
    return {
        "credential": credential,
        "name": name,
        "layout": layout,
        "fields": names,
        "paused": paused,
    }


def parse_attestation(data: bytes) -> dict[str, Any]:
    r = _Reader(data)
    if r.take(1)[0] != _ATTESTATION:
        raise ValueError("not an attestation")
    nonce, credential, schema = r.key(), r.key(), r.key()
    payload = r.blob()
    signer = r.key()
    expiry = struct.unpack("<q", r.take(8))[0]
    return {
        "nonce": nonce,
        "credential": credential,
        "schema": schema,
        "data": payload,
        "signer": signer,
        "expiry": expiry,
    }


_FIXED = {
    0: "<B",
    1: "<H",
    2: "<I",
    3: "<Q",
    5: "<b",
    6: "<h",
    7: "<i",
    8: "<q",
    10: "<?",
    11: "<I",
}
_FIXED_SIZE = {4: 16, 9: 16}
_VEC_ELEMENT = {
    13: 1,
    14: 2,
    15: 4,
    16: 8,
    17: 16,
    18: 1,
    19: 2,
    20: 4,
    21: 8,
    22: 16,
    23: 1,
    24: 4,
}


def decode_fields(layout: list[int], names: list[str], data: bytes) -> dict[str, Any]:
    """Decode attestation data per the schema layout. Strict: must consume all bytes."""
    r = _Reader(data)
    out: dict[str, Any] = {}
    for type_id, name in zip(layout, names, strict=True):
        if type_id in _FIXED:
            fmt = _FIXED[type_id]
            (value,) = struct.unpack(fmt, r.take(struct.calcsize(fmt)))
            if type_id == 10 and value not in (True, False):
                raise ValueError("invalid bool")
        elif type_id in _FIXED_SIZE:
            value = int.from_bytes(r.take(16), "little", signed=type_id == 9)
        elif type_id == 12:
            value = r.blob().decode("utf-8")
        elif type_id in _VEC_ELEMENT:
            r.take(r.u32() * _VEC_ELEMENT[type_id])
            value = None  # not used by supported claims
        elif type_id == 25:
            for _ in range(r.u32()):
                r.blob()
            value = None
        else:
            raise ValueError("unknown schema data type")
        out[name] = value
    if r.pos != len(data):
        raise ValueError("trailing attestation data")
    return out


# ---------------------------------------------------------------- provider


class AttestationUnavailable(Exception):
    pass


class SasAttestationProvider:
    def __init__(
        self,
        policy: TrustPolicy | None,
        rpc: RpcCall,
        *,
        cache_ttl: int = 0,
        now: Callable[[], datetime] | None = None,
    ) -> None:
        self.policy = policy
        self._rpc = rpc
        self.cache_ttl = cache_ttl
        self._now = now or (lambda: datetime.now(UTC))

    async def fetch_many(self, wallets: list[str]) -> dict[str, AttestationSignals]:
        now = self._now()
        if self.policy is None:
            return {
                w: AttestationSignals(
                    address=w,
                    status="not_configured",
                    observed_at=now,
                    limitations=[
                        "No SAS trust policy is configured; attestations were not checked."
                    ],
                )
                for w in wallets
            }
        results: dict[str, AttestationSignals] = {}
        todo: list[str] = []
        for wallet in wallets:
            hit = _cache.get(wallet) if self.cache_ttl > 0 else None
            if hit and hit[0] > time.monotonic():
                results[wallet] = hit[1]
            else:
                todo.append(wallet)
        if todo:
            try:
                fresh = await self._lookup(todo)
            except Exception as exc:  # RPC failure of any kind: report, never guess
                logger.warning("sas_lookup_failed", error_type=type(exc).__name__)
                fresh = {
                    w: AttestationSignals(
                        address=w,
                        status="unavailable",
                        observed_at=now,
                        limitations=["The attestation data source was unavailable."],
                    )
                    for w in todo
                }
            for wallet, signals in fresh.items():
                results[wallet] = signals
                if signals.status == "checked" and self.cache_ttl > 0:
                    if len(_cache) >= _CACHE_MAX:
                        _cache.pop(next(iter(_cache)), None)
                    _cache[wallet] = (time.monotonic() + self.cache_ttl, signals)
        return results

    async def _get_accounts(self, keys: list[str]) -> tuple[dict[str, dict | None], int | None]:
        found: dict[str, dict | None] = {}
        slot: int | None = None
        for i in range(0, len(keys), _MAX_ACCOUNTS_PER_CALL):
            chunk = keys[i : i + _MAX_ACCOUNTS_PER_CALL]
            result = await self._rpc(
                "getMultipleAccounts", [chunk, {"encoding": "base64", "commitment": "confirmed"}]
            )
            values = result.get("value") if isinstance(result, dict) else None
            if not isinstance(values, list) or len(values) != len(chunk):
                raise AttestationUnavailable("malformed getMultipleAccounts response")
            context_slot = (result.get("context") or {}).get("slot")
            if isinstance(context_slot, int):
                slot = context_slot if slot is None else min(slot, context_slot)
            found.update(dict(zip(chunk, values, strict=True)))
        return found, slot

    @staticmethod
    def _raw(account: dict | None) -> bytes | None:
        """Account bytes, only if the account is owned by the SAS program."""
        if not account or account.get("owner") != SAS_PROGRAM_ID:
            return None
        payload = account.get("data")
        if not (isinstance(payload, list) and payload and isinstance(payload[0], str)):
            return None
        try:
            return base64.b64decode(payload[0], validate=True)
        except ValueError:
            return None

    async def _lookup(self, wallets: list[str]) -> dict[str, AttestationSignals]:
        assert self.policy is not None
        now = self._now()
        issuer_keys = sorted(
            {i.credential for i in self.policy.issuers}
            | {s.schema_address for i in self.policy.issuers for s in i.schemas}
        )
        targets = {
            (wallet, issuer.credential, trust.schema_address): attestation_address(
                issuer.credential, trust.schema_address, wallet
            )
            for wallet in wallets
            for issuer in self.policy.issuers
            for trust in issuer.schemas
        }
        accounts, slot = await self._get_accounts(issuer_keys + sorted(set(targets.values())))

        credentials: dict[str, dict | None] = {}
        schemas: dict[str, dict | None] = {}
        for issuer in self.policy.issuers:
            credentials[issuer.credential] = self._safe(
                parse_credential, self._raw(accounts.get(issuer.credential))
            )
            for trust in issuer.schemas:
                schemas[trust.schema_address] = self._safe(
                    parse_schema, self._raw(accounts.get(trust.schema_address))
                )

        out: dict[str, AttestationSignals] = {}
        for wallet in wallets:
            evidence: list[AttestationEvidence] = []
            for issuer in self.policy.issuers:
                for trust in issuer.schemas:
                    address = targets[(wallet, issuer.credential, trust.schema_address)]
                    raw = self._raw(accounts.get(address))
                    if raw is None:
                        if accounts.get(address):  # exists but not a SAS-owned account
                            evidence.append(
                                self._evidence(
                                    issuer,
                                    trust,
                                    address,
                                    now,
                                    slot,
                                    "invalid",
                                    ["Account is not owned by the Solana Attestation Service."],
                                )
                            )
                        continue  # no attestation: absence is not evidence
                    evidence.append(
                        self._verify(
                            wallet,
                            issuer,
                            trust,
                            address,
                            raw,
                            credentials[issuer.credential],
                            schemas[trust.schema_address],
                            now,
                            slot,
                        )
                    )
            out[wallet] = AttestationSignals(
                address=wallet,
                status="checked",
                evidence=evidence,
                observed_at=now,
                slot=slot,
                limitations=(
                    [] if evidence else ["No attestations from trusted issuers were found."]
                ),
            )
        return out

    @staticmethod
    def _safe(parser: Callable[[bytes], dict], raw: bytes | None) -> dict | None:
        if raw is None:
            return None
        try:
            return parser(raw)
        except (ValueError, struct.error, IndexError):
            return None

    @staticmethod
    def _evidence(
        issuer, trust, address, now, slot, status, reasons, **extra
    ) -> AttestationEvidence:
        return AttestationEvidence(
            claim=trust.claim,
            status=status,
            reasons=reasons,
            issuer=issuer.name,
            credential=issuer.credential,
            schema=trust.schema_address,
            attestation_address=address,
            observed_at=now,
            slot=slot,
            **extra,
        )

    def _verify(self, wallet, issuer, trust, address, raw, credential, schema, now, slot):
        def make(status: str, reasons: list[str], **extra) -> AttestationEvidence:
            return self._evidence(issuer, trust, address, now, slot, status, reasons, **extra)

        try:
            att = parse_attestation(raw)
        except (ValueError, struct.error):
            return make("invalid", ["Attestation account could not be decoded."])
        known = {
            "authority": credential["authority"] if credential else None,
            "schema_name": schema["name"] if schema else None,
            "signer": att["signer"],
        }
        expires_at = datetime.fromtimestamp(att["expiry"], tz=UTC) if att["expiry"] > 0 else None
        extra = {**known, "expires_at": expires_at}

        if (
            att["nonce"] != wallet
            or att["credential"] != issuer.credential
            or (att["schema"] != trust.schema_address)
        ):
            return make(
                "invalid",
                ["Attestation does not bind to this wallet, credential and schema."],
                **extra,
            )
        reasons: list[str] = []
        if credential is None:
            reasons.append("Issuer credential could not be read or is not a SAS credential.")
        elif credential["authority"] != issuer.authority:
            reasons.append("Credential authority does not match the trusted issuer authority.")
        elif att["signer"] not in credential["signers"]:
            reasons.append("Signer is not an authorized signer of the credential.")
        elif issuer.allowed_signers is not None and att["signer"] not in issuer.allowed_signers:
            reasons.append("Signer is not in the trusted signer list.")
        if schema is None:
            reasons.append("Schema could not be read or is not a SAS schema.")
        elif schema["credential"] != issuer.credential:
            reasons.append("Schema does not belong to the trusted credential.")
        if reasons:
            return make("untrusted", reasons, **extra)
        if att["expiry"] != 0 and att["expiry"] <= int(now.timestamp()):
            return make("expired", ["Attestation has expired."], **extra)
        try:
            fields = decode_fields(schema["layout"], schema["fields"], att["data"])
        except (ValueError, struct.error, UnicodeDecodeError):
            return make("invalid", ["Attestation data does not match its schema."], **extra)
        if trust.field not in fields:
            return make("invalid", [f"Schema has no field '{trust.field}'."], **extra)
        value = fields[trust.field]
        met = self._claim_met(trust, value)
        if met is None:
            return make(
                "invalid",
                [f"Field '{trust.field}' has an unsupported type for {trust.claim}."],
                **extra,
            )
        return make("verified", [], claim_met=met, value=value, **extra)

    @staticmethod
    def _claim_met(trust: SchemaTrust, value: Any) -> bool | None:
        if trust.claim == "reputation":
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                return None
            return value >= (trust.min_value if trust.min_value is not None else 0)
        return value if isinstance(value, bool) else None
