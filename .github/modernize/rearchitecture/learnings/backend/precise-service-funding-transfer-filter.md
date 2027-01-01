# Precise Service-Funding Transfer Filtering

Keep a labelled-service-funded wallet eligible for behavior scoring and identify only its qualifying first incoming transfer for exclusion.

## What Happened

In CredLayer task `group-1-exchange-service-funding`, `service_funded` previously discarded the funding source and the scorer needed to avoid counting the exchange's own funding event without suppressing the user's later behavior. The resolver now propagates source, amount, first-seen time, path, and transaction signature; the scorer filters a transfer only when its signature, source, destination, and amount match that metadata. The provider signal cache key was versioned because the cached signal contract changed.

## Takeaway

Do not treat a wallet funded by a known service as the service itself. Preserve enough first-transfer identity to exclude that event from transfer-based heuristics while keeping the wallet's transactions eligible for all other rules. When extending serialized provider signals, bump the cache namespace if stale entries could carry old status semantics.

## Example

```python
if (
    wallet.funding_status == "funded_by_known_service"
    and transfer.signature == wallet.funding_transfer_signature
    and transfer.source == wallet.funding_source
    and transfer.destination == wallet.address
    and transfer.amount == wallet.funding_amount_lamports
):
    continue
```

## History

- 2027-01-01 (`Credlayer/group-1-exchange-service-funding`): initial
