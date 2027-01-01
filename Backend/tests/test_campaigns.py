import csv
import io
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from credlayer.api.v1.campaigns import (
    ImportWalletsRequest,
    ReviewDecisionRequest,
    _campaign_for_owner,
    export_campaign_csv,
)


class FakeResult:
    def __init__(self, value):
        self.value = value

    def scalar_one_or_none(self):
        return self.value


class FakeDatabase:
    def __init__(self, campaign):
        self.campaign = campaign

    async def execute(self, statement):
        parameters = statement.compile().params.values()
        if self.campaign.id in parameters and self.campaign.owner_wallet in parameters:
            return FakeResult(self.campaign)
        return FakeResult(None)


class FakeWalletResult:
    def __init__(self, wallets):
        self.wallets = wallets

    def scalars(self):
        return self.wallets


class FakeExportDatabase:
    def __init__(self, wallets):
        self.wallets = wallets

    async def execute(self, statement):
        return FakeWalletResult(self.wallets)


async def _campaign_csv(monkeypatch, wallets):
    async def allow_campaign_owner(*args):
        return None

    monkeypatch.setattr("credlayer.api.v1.campaigns._campaign_for_owner", allow_campaign_owner)
    return await export_campaign_csv(
        uuid4(),
        SimpleNamespace(owner_wallet="owner"),
        FakeExportDatabase(wallets),
    )


async def _csv_rows(response):
    content = "".join([chunk async for chunk in response.body_iterator])
    return list(csv.reader(io.StringIO(content)))


def test_wallet_import_rejects_invalid_solana_address():
    with pytest.raises(ValidationError):
        ImportWalletsRequest(addresses=["not-a-wallet"])


def test_review_decision_rejects_unknown_value():
    with pytest.raises(ValidationError):
        ReviewDecisionRequest(decision="allow", rationale="Not an allowed decision")


@pytest.mark.asyncio
async def test_campaign_owner_guard_hides_other_owners_campaign():
    campaign_id = uuid4()
    campaign = SimpleNamespace(id=campaign_id, owner_wallet="owner-a")
    db = FakeDatabase(campaign)

    assert await _campaign_for_owner(db, campaign_id, "owner-a") is campaign
    with pytest.raises(HTTPException) as exc_info:
        await _campaign_for_owner(db, campaign_id, "owner-b")
    assert exc_info.value.status_code == 404


@pytest.mark.asyncio
async def test_campaign_csv_includes_risk_fields_and_empty_values(monkeypatch):
    populated = SimpleNamespace(
        address="wallet-a",
        screening_status="screened",
        assessment={
            "riskLevel": "medium",
            "riskScore": 42.5,
            "fundingStatus": "resolved",
            "limitations": [],
        },
        review_decision={"decision": "review"},
    )
    unavailable = SimpleNamespace(
        address="wallet-b",
        screening_status="not_assessed",
        assessment={},
        review_decision=None,
    )

    rows = await _csv_rows(await _campaign_csv(monkeypatch, [populated, unavailable]))

    assert rows[0] == [
        "address",
        "screening_status",
        "assessment_status",
        "review_decision",
        "limitation",
        "risk_score",
        "funding_status",
    ]
    assert rows[1] == ["wallet-a", "screened", "medium", "review", "", "42.5", "resolved"]
    assert rows[2] == ["wallet-b", "not_assessed", "unknown", "", "", "", ""]


@pytest.mark.asyncio
@pytest.mark.parametrize("prefix", ["=", "+", "-", "@"])
async def test_campaign_csv_escapes_formula_prefixes_in_existing_and_new_fields(
    monkeypatch, prefix
):
    formula = f"{prefix}formula"
    wallet = SimpleNamespace(
        address=formula,
        screening_status=formula,
        assessment={
            "riskLevel": formula,
            "riskScore": formula,
            "fundingStatus": formula,
            "limitations": [formula],
        },
        review_decision={"decision": formula},
    )

    rows = await _csv_rows(await _campaign_csv(monkeypatch, [wallet]))

    assert rows[1] == [f"'{formula}"] * 7
