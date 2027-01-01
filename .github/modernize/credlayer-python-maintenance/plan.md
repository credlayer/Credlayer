# CredLayer Python Maintenance Plan

**Project:** CredLayer  
**Workspace:** `D:\projects\Credlayer`  
**Language:** Python 3.12 (Backend)  
**Plan scope:** Four explicitly requested changes; no broader modernization.

## Overview

Implement four bounded backend/repository changes: make synchronized behavior
evidence non-duplicative, allow the production frontend origin by default,
improve campaign CSV risk fields and spreadsheet safety, and stop tracking
specified local artifacts while retaining their working copies. Each change
will be validated and recorded in its own local commit. Do not push.

## Technical Context

- **Language:** Python 3.12
- **Framework:** FastAPI
- **Backend tests:** `Backend/tests/`, configured for pytest
- **Dependency/build configuration:** `Backend/pyproject.toml`
- **Relevant modules:** `credlayer.sybil.scorer`, `credlayer.core.config`,
  and `credlayer.api.v1.campaigns`

## Work Breakdown

1. Prevent synchronized activity and repeated-identical-behavior from counting
   the same program-list match twice; timing plus program-list coincidence
   alone must remain low risk, and medium risk requires an independent signal.
2. Add `https://credlayer.vercel.app` to the default CORS origin list.
3. Add `risk_score` and `funding_status` to campaign CSV exports and neutralize
   spreadsheet formulas in every exported value starting with `=`, `+`, `-`,
   or `@`.
4. Stop tracking only the confirmed local artifact files named in task 004,
   using index-only removal and ignore rules; preserve all local copies and all
   unrelated tracked files.

## Commit and Worktree Constraints

- Make exactly one local implementation commit for each of the four tasks,
  in task order; do not combine task changes into a shared commit.
- Do not push.
- Do not stage, restore, delete, overwrite, or otherwise alter the pre-existing
  worktree deletions present when planning began under
  `.github/modernize/rearchitecture/` and
  `.github/modernize/sybil-behavior-and-cleanup/`.
- The ignore/index cleanup must not remove working copies. Use the exact
  tracked-file list in task 004, not broad untracking commands.
- Review each task's diff and the final aggregate diff. Keep plan artifacts
  separate from the four implementation commits unless separately requested.

## Validation

- Add focused regression tests alongside each functional change.
- For task 001, cover six distinct wallets using one launch program with
  matching activity within three seconds. Confirm the shared program/timing
  match does not produce duplicate evidence, timing plus program alone remains
  low risk, and medium risk is possible only with a separate independent
  signal.
- For task 003, assert the CSV header and values for both new columns and test
  formula escaping for all four required leading characters.
- For task 004, check the exact tracked-file set, confirm ignore matching, and
  verify the local files still exist after index-only removal.
- Run the full backend suite after all changes:
  `cd Backend; python -m pytest`
- Review `git diff` and `git diff --cached` before considering any future push.
  No push is part of this plan.

## Execution Readiness

**Status: Ready**

All requested behavior, the production origin, the regression scenario, the
exact tracked-file scope, and the four-commit/no-push constraints are explicit.
No target or policy decision remains unresolved. Execution is expected to be
performed as a direct Python code-change workflow, not through a Java/.NET-only
modernization generator.

## Open Questions & Questionnaire

None.
