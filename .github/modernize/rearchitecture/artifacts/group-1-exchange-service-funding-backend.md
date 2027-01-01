# group-1-exchange-service-funding — Backend Implementation

## Summary

Implemented the approved group-1 exchange/service funding behavior and committed the nine code and test files as `5be5b44ea43ec8dedcb45d384ef296b6f72bfe3b` (`fix: distinguish service-funded wallets`). No push was made.

## Deliverables

- [batch-report.yaml](./batch-report.yaml) — changed files, acceptance traceability, test and validation results.
- [tasks-to-impl.yaml](./checkpoints/tasks-to-impl.yaml) — task-to-code checkpoint.

## Upstream Artifacts Consumed

- `.github/modernize/sybil-behavior-and-cleanup/plan.md` — approved group boundaries and commit policy.
- `.github/modernize/sybil-behavior-and-cleanup/.metadata/tasks.json` — group-1 acceptance criteria and required tests.

## Evidence Mapping

- `tasks.json#group-1.acceptanceCriteria[0]` → `FundingResolver.resolve` returns `known_service` only for the screened address itself when labelled; resolver regression verifies own-wallet and funder-only distinction.
- `tasks.json#group-1.acceptanceCriteria[1]` → labelled funder source, transfer signature, amount, time, and path are preserved in funding resolution; source and path reach API assessments, verified by resolver and `POST /api/v1/screen` tests.
- `tasks.json#group-1.acceptanceCriteria[2]` → scorer continues evaluating user-wallet transactions and excludes only the exact identified service-funded transfer from shared-funding, fan-in/out, and repeated-amount evidence; scoring regression checks exclusions and remaining behavior signals.
- `tasks.json#group-1.acceptanceCriteria[3]` → backend response model, frontend type, and assessment label use `funded_by_known_service`; API and component tests verify status/source/path and label.

## Test Results

- Backend command: `.\Backend\.venv\Scripts\python.exe -m pytest Backend/tests/test_funding_resolver.py Backend/tests/test_sybil_scoring.py Backend/tests/test_solana_adapter.py Backend/tests/test_screen_api.py -q`
  - Passed: 45; Failed: 0; Skipped: 0.
  - Includes the screen API integration test: `POST /api/v1/screen` returned HTTP 200 with the new funding status, source, and path.
- Frontend command: `npm test` (from `Frontend`)
  - Passed: 18; Failed: 0; Skipped: 0.
- Frontend `npm run type-check`: passed.
- Ruff on modified backend files: passed.
- ESLint on modified frontend files: passed.
- Prettier check on modified frontend files: passed.
- Full frontend `npm run lint`: not clean due to 12 existing errors and 1 warning in unrelated files; targeted lint on all modified frontend files passed. Details are recorded in `batch-report.yaml`.
