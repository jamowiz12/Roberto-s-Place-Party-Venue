# Functional and Nonfunctional Requirements

## Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-001 | New registrations always create a Client profile. | Must |
| FR-002 | Unified login routes to the four role workspaces from the trusted database role. | Must |
| FR-003 | Public pages remain available without authentication. | Must |
| FR-004 | Active packages remain publicly browsable. | Must |
| FR-005 | Menu and gallery filters return matching records and an empty state. | Should |
| FR-006 | Inquiry submission creates a persistent database record or reports failure. | Must |
| FR-007 | Client creates reservations and views only owned records. | Must |
| FR-008 | Server calculates reservation totals from active package price and guest count. | Must |
| FR-009 | New reservations begin pending/unpaid. | Must |
| FR-010 | Guest count is 1–5000. | Must |
| FR-011 | Event date cannot be in the past. | Must |
| FR-012 | Event time and event type are validated. | Must |
| FR-013 | Manager confirms duration/end time and reviews overlap flags. | Must |
| FR-014 | Only Manager approves/rejects reservations. | Must |
| FR-015 | Reservation rejection stores a reason and actor. | Must |
| FR-016 | Client submits Cash, GCash-in-person, or Maya-in-person payments. | Must |
| FR-017 | Down payment is 50%; full and balance types settle the permitted remaining amount. | Must |
| FR-018 | GCash/Maya require proof; Cash may lack proof. | Must |
| FR-019 | Pending/rejected payments do not count toward paid balance. | Must |
| FR-020 | Only verified payments affect received balance. | Must |
| FR-021 | Payment submissions use idempotency keys and transaction locks. | Must |
| FR-022 | Only Manager verifies/rejects or records in-person payments. | Must |
| FR-023 | Payment verification/rejection/recording stores an audit reason and actor. | Must |
| FR-024 | Verified payments generate private acknowledgments. | Must |
| FR-025 | Administrator manages staff roles/accounts/settings/audit/global reports, not Manager operations. | Must |
| FR-026 | Inventory manages stock, allocations, usage, equipment return/damage/loss. | Must |
| FR-027 | Approved events only can reserve inventory. | Must |
| FR-028 | Reserved and consumed quantities are separate. | Must |
| FR-029 | Allocations cannot exceed available stock. | Must |
| FR-030 | Historical reservations, payments, inventory movements, and audit records remain preserved. | Must |

## Nonfunctional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-001 | Security | Centralized server-only authorization and independent database authorization. |
| NFR-002 | Security | RLS prevents cross-owner/direct unauthorized access. |
| NFR-003 | Security | Service-role credentials remain server-only. |
| NFR-004 | Security | Proofs/acknowledgments remain private and use short-lived signed URLs. |
| NFR-005 | Reliability | Financial, approval, and inventory operations are atomic and race-safe. |
| NFR-006 | Integrity | Historical financial and inventory records cannot be silently deleted. |
| NFR-007 | Usability | Responsive desktop/tablet/mobile UI with accessible controls. |
| NFR-008 | Usability | Consistent forms, tables, filters, dialogs, badges, loading, empty, success, and error states. |
| NFR-009 | Maintainability | Feature modules and centralized server-only services/DAL. |
| NFR-010 | Performance | Appropriate indexes and bounded report/result queries. |
| NFR-011 | Quality | ISO/IEC 25010:2023 used as a quality reference. |

## Confirmed Data Requirements

- Existing payment-provider values remain compatible.
- Existing legacy receipt field remains compatible.
- Private proof size remains 5 MB.
- Proof formats remain JPEG, PNG, WebP, PDF.
- Existing package and reservation price snapshots remain preserved.
