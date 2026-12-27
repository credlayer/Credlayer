from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from credlayer.api.v1.campaigns import (
    ImportWalletsRequest,
    ReviewDecisionRequest,
    _campaign_for_owner,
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
