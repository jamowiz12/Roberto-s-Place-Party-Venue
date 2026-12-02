# Confirmed Business Rules and Workflows

## 1. Reservation Rules

Confirmed:

- New reservations begin `pending` and `unpaid`.
- Client submits event date, preferred start time, event type, guest count, package, and optional selections.
- Manager confirms duration and end time.
- Multiple events may occur on the same date.
- Schedule conflicts use timestamp interval overlap: existing start is before requested end and requested start is before existing end.
- Events ending exactly when another starts do not overlap unless a future approved buffer policy says otherwise.
- Pending events are not confirmed venue commitments.
- Only Manager approves or rejects reservations.
- Rejection requires a reason.
- Guest count is 1–5000.
- Event date cannot be in the past.
- Event time must be a valid `HH:MM` value.
- Event type is required.
- Package must be active and have a positive price.
- Server calculates total as package price per person × guest count.
- Historical package price and selection snapshots remain preserved.

## 2. Scheduling Workflow

1. Client submits a pending reservation.
2. Server validates input and calculates the reservation total.
3. Manager reviews date, start time, duration, guest count, package, and selections.
4. Manager confirms end time.
5. Database or service compares approved event intervals.
6. Overlaps are flagged for Manager review.
7. Manager decides whether to approve or reject; overlap does not imply automatic rejection.
8. Approved events become eligible for inventory allocation.

TBD:

- Venue timezone.
- Setup/cleanup buffer duration.
- Schedule override policy and whether override is configurable.

## 3. Payment Rules

Confirmed:

- No online payment gateway.
- Methods: Cash, GCash in person, Maya in person.
- Types: down payment, full payment, balance payment.
- Down payment equals 50% of reservation total.
- Full payment settles the remaining available amount.
- Balance payment settles a submitted outstanding amount.
- GCash/Maya require proof; Cash may not require proof.
- Pending/rejected payments do not count as received.
- Only verified payments affect paid balance.
- Duplicate submissions are prevented with idempotency keys.
- Reservation/payment locking prevents race conditions.
- Manager verification or rejection requires a recorded reason.
- Manager-recorded payments require an audit reason and actual Manager identity.
- Acknowledgments are generated and stored privately.
- Existing legacy receipts and audit actions remain compatible.

## 4. Payment Submission Workflow

1. Client selects a reservation and payment type/method.
2. Server loads the trusted reservation total and verified/pending payments.
3. Server calculates the permissible amount.
4. GCash/Maya proof is uploaded to private storage under the Client-owned path.
5. Server validates size, MIME type, storage path, and object existence.
6. Database locks the reservation and applies the idempotency key.
7. A pending payment and submitted audit record are created.
8. Reservation payment status is recalculated.

## 5. Manager Verification Workflow

1. Manager opens a pending payment and proof.
2. Manager selects verify or reject and enters a reason.
3. Database locks the reservation and payment.
4. Verification must not exceed the remaining total.
5. Verified payment stores actual verifier and timestamp.
6. Rejected payment stores status and reason.
7. Audit history preserves previous and new values.
8. Verified payment generates/stores a private acknowledgment.
9. Paid status is recalculated from verified totals.

## 6. Manager In-Person Payment Workflow

1. Manager chooses reservation, amount type, and in-person method.
2. Manager enters optional reference and required audit reason.
3. Server calculates the exact amount and prevents overpayment.
4. Database creates a verified payment with the actual Manager as actor.
5. Audit action records the operational reason.
6. Historical `admin_recorded` records remain preserved and untouched.

## 7. Inquiry Workflow

Statuses:

- New
- In Progress
- Responded
- Closed

Workflow:

1. Submitter provides details, email, optional contact number, event type, and message.
2. Server creates a persistent `New` inquiry.
3. Manager reviews and updates status and follow-up history.
4. Assignment remains optional and TBD until the business confirms assignment rules.
5. Status history records actor, previous status, new status, reason, and timestamp.
6. Success feedback appears only after insertion succeeds.

## 8. Inventory Allocation and Consumption

1. A Manager coordinates inventory needs for an approved event.
2. Inventory checks an item and approved reservation.
3. Pending reservations do not reserve confirmed stock.
4. Allocation cannot exceed available quantity.
5. Reserved and consumed quantities are stored separately.
6. Allocations and stock movements use transactions and locks.
7. Consumables have actual event usage recorded after the event.
8. Reusable equipment is checked out and checked back in.
9. Damage, loss, and missing quantities are recorded separately.
10. Historical stock movements remain append-only.

TBD:

- Units and conversion rules.
- Recipes and ingredient quantities.
- Suppliers and purchasing rules.
- Initial stock values.
- Low-stock thresholds and alerts.
- Equipment damage or replacement valuation.

## 9. Package, Menu, and Gallery

Package, menu, and gallery management are proposed Manager responsibilities. Ownership remains configurable until the business confirms it. Public browsing remains available.
