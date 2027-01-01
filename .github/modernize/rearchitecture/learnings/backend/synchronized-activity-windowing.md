# Synchronized Activity Windowing

Group synchronized transactions by the exact non-generic program list and real block-time windows, with slot fallback only for transactions missing block time.

## What Happened

In CredLayer task `group-2-synchronized-activity`, slot-first bucketing ignored reliable timestamps, fixed time buckets missed events across boundaries, and multiple matching groups could add duplicate factors to one wallet. The scorer now uses sliding block-time windows, separate slot-only fallback groups, exact program-list matching, and connected components to emit a single factor for each connected cohort.

## Takeaway

Do not treat slot and timestamp as interchangeable: use a timestamp whenever present, and let only missing-time transactions use the slot fallback. Require a non-empty program list with at least one non-generic program. When match groups overlap, merge them into connected components before creating factors; this caps each wallet at one factor while leaving unrelated cohorts separate.

## History

- 2027-01-01 (Credlayer/group-2-synchronized-activity): initial
