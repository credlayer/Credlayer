from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from credlayer.api.deps import get_db_session
from credlayer.api.session_auth import require_console_session
from credlayer.main import create_app

OWNER = "11111111111111111111111111111111"
OTHER_OWNER = "11111111111111111111111111111112"


class FakeResult:
    def __init__(self, rows):
        self.rows = rows

    def scalars(self):
        return self

    def all(self):
        return self.rows

    def scalar_one_or_none(self):
        return self.rows[0] if self.rows else None


class FakeDatabase:
    def __init__(self, runs):
        self.runs = runs

    async def scalar(self, _statement):
        return sum(run.owner_wallet == OWNER for run in self.runs)

    async def execute(self, statement):
        values = list(statement.compile().params.values())
        owner_wallet = OWNER if OWNER in values else OTHER_OWNER if OTHER_OWNER in values else None
        run_id = next((value for value in values if isinstance(value, UUID)), None)
        rows = [
            run
            for run in self.runs
            if (owner_wallet is None or run.owner_wallet == owner_wallet)
            and (run_id is None or run.id == run_id)
        ]
        rows.sort(key=lambda run: (run.created_at, run.id), reverse=True)
        offset = statement._offset_clause.value if statement._offset_clause is not None else 0
        limit = statement._limit_clause.value if statement._limit_clause is not None else len(rows)
        rows = rows[offset : offset + limit]
        return FakeResult(rows)

    async def delete(self, run):
        self.runs.remove(run)

    async def commit(self):
        return None


def _client(database):
    app = create_app()
    app.dependency_overrides[require_console_session] = lambda: SimpleNamespace(
        wallet_address=OWNER
    )

    async def get_test_db():
        yield database

    app.dependency_overrides[get_db_session] = get_test_db
    return TestClient(app)


def test_screening_history_is_paginated_and_owner_scoped():
    owned_id = uuid4()
    rows = [
        SimpleNamespace(
            id=owned_id,
            owner_wallet=OWNER,
            request={"wallets": [OWNER]},
            result={"assessmentMode": "complete"},
            created_at=datetime.now(UTC),
        ),
        SimpleNamespace(
            id=uuid4(),
            owner_wallet=OWNER,
            request={"wallets": [OWNER]},
            result={"assessmentMode": "complete"},
            created_at=datetime(2026, 12, 1, tzinfo=UTC),
        ),
        SimpleNamespace(
            id=uuid4(),
            owner_wallet=OTHER_OWNER,
            request={"wallets": [OTHER_OWNER]},
            result={"assessmentMode": "complete"},
            created_at=datetime.now(UTC),
        ),
    ]

    with _client(FakeDatabase(rows)) as client:
        page = client.get("/api/v1/developer/screening-runs?offset=0&limit=1")
        opened = client.get(f"/api/v1/developer/screening-runs/{owned_id}")
        foreign = client.get(f"/api/v1/developer/screening-runs/{rows[2].id}")

    assert page.status_code == 200
    assert page.json()["data"]["total"] == 2
    assert page.json()["data"]["hasMore"] is True
    assert [item["id"] for item in page.json()["data"]["items"]] == [str(owned_id)]
    assert opened.status_code == 200
    assert opened.json()["data"]["request"]["wallets"] == [OWNER]
    assert foreign.status_code == 404


def test_screening_history_delete_only_removes_owned_run():
    owned = SimpleNamespace(
        id=uuid4(),
        owner_wallet=OWNER,
        request={},
        result={},
        created_at=datetime.now(UTC),
    )
    foreign = SimpleNamespace(
        id=uuid4(),
        owner_wallet=OTHER_OWNER,
        request={},
        result={},
        created_at=datetime.now(UTC),
    )
    database = FakeDatabase([owned, foreign])

    with _client(database) as client:
        deleted = client.delete(f"/api/v1/developer/screening-runs/{owned.id}")
        foreign_delete = client.delete(
            f"/api/v1/developer/screening-runs/{foreign.id}"
        )

    assert deleted.status_code == 200
    assert deleted.json()["data"]["deleted"] is True
    assert database.runs == [foreign]
    assert foreign_delete.status_code == 404
