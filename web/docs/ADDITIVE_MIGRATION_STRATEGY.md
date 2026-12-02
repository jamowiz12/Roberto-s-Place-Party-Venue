# Additive Database Migration Strategy

## Status

This is a proposed strategy only. No migration was created or applied in Phase 2.

## Preservation Principles

1. Do not edit or overwrite existing migrations.
2. Use new timestamped additive migrations.
3. Never reset or drop existing data.
4. Preserve reservations, packages, users, payments, payment audits, and storage objects.
5. Preserve legacy receipt fields and payment-provider values until verified.
6. Remote deployment requires separate explicit authorization.

## Existing Objects to Preserve

- `profiles`
- `packages`
- `reservations`
- `reservation_payments`
- `reservation_payment_audit`
- Existing reservation/payment RPC functions
- `payment-receipts` private bucket
- Legacy `receipt_url`
- Legacy `payment_provider` compatibility values
- Historical `admin_recorded` audit actions
- Existing migration and archive files

## Proposed Migration Sequence

### A. Canonical Role Migration

- Map `admin` to `administrator`.
- Map `customer` to `client`.
- Preserve role assignment history if approved.
- Add role constraints only after live-value verification.
- Keep compatibility helpers until all application call sites are migrated.

### B. Scheduling Migration

- Add canonical event start/end timestamps.
- Preserve legacy date/time fields.
- Add overlap checking and schedule indexes.
- Do not add timezone, setup, cleanup, or override policy until confirmed.

### C. Inquiry Migration

- Add inquiries and inquiry status-history tables.
- Add RLS and secure insert/status-transition functions.
- Add indexes for status, assignment, and timestamp.

### D. Menu and Gallery Migration

- Add entities only after ownership and data requirements are confirmed.
- Preserve public package behavior.

### E. Inventory Migration

- Add inventory categories and items.
- Add append-only stock movements.
- Add reservation allocations and actual usage.
- Add equipment records, returns, damage, loss, and missing records.
- Add transaction/locking functions and RLS.
- Insert no recipes, units, suppliers, or opening stock without business confirmation.

### F. Authorization Migration

- Add/restrict four-role helper functions.
- Remove Administrator inheritance from Manager approval/payment operations.
- Preserve legacy `is_admin()` only as temporary compatibility where required.
- Revoke broad function/table grants and add scoped grants.

### G. Storage and RLS Review

- Preserve private `payment-receipts` storage.
- Preserve 5 MB limit and JPEG/PNG/WebP/PDF proofs.
- Preserve private text/plain acknowledgments.
- Prevent Inventory and Administrator unintended proof access.

## 8. Finalized Migration Dependencies

The implementation migration sequence is:

1. **Role compatibility migration** — introduce canonical role values or a canonical compatibility view while retaining legacy `admin` and `customer` records.
2. **Role audit migration** — preserve role assignment and account activation history.
3. **Authorization migration** — replace legacy `is_admin()` dependencies for Manager-only functions and add independent canonical role checks.
4. **Scheduling migration** — add canonical start/end timestamps after the reservation table; preserve legacy date/time fields.
5. **Inquiry migration** — can proceed independently after canonical role/profile helpers exist.
6. **Inventory migration** — depends on canonical role checks and approved reservation status fields.
7. **RLS/storage migration** — verify proof ownership and remove Administrator/Inventory financial overreach.
8. **Menu/gallery migration** — optional until package/menu/gallery ownership and data rules are confirmed.

Role transfer rule:

- `admin` → `administrator` for account and system oversight compatibility.
- `customer` → `client` for owner access compatibility.
- Existing payment verification and reservation approval must be migrated to `manager`, not inherited by `administrator`.
- Existing `admin_recorded` payment audit actions remain historical records and are not rewritten or reclassified.

Do not remove legacy payment-provider constraints or legacy receipt fields until live records and application call sites are verified.

## Verification Before and After

Before migration:

- Capture schema and record counts.
- Verify live roles and payment-provider values.
- Verify reservation/package/payment foreign keys.
- Verify audit actor records.
- Verify private storage paths.

After migration:

- Verify existing record counts.
- Verify no orphaned reservation/payment/audit records.
- Verify role mapping and legacy compatibility.
- Run RLS and direct RPC authorization tests.
- Reverify existing financial and audit totals.

## Rollback and Deployment

- Prefer additive compensating migrations over destructive rollback.
- Do not delete historical records to resolve migration conflicts.
- Production backup, rollback, and recovery procedures remain TBD until separate authorization.
- No remote push or production migration is authorized by Phase 2.
