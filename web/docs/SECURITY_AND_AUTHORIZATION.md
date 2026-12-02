# Security and Authorization Architecture

## 1. Trust Boundaries

- Browser input is untrusted.
- Supabase Auth establishes identity.
- `public.profiles.role` establishes the trusted application role.
- Server Components, Server Actions, route handlers, and RPC functions independently authorize operations.
- RLS protects direct database access.
- Storage policies protect private documents.
- Next.js layouts and proxy logic are not the sole authorization mechanism.

## 2. Authentication

- Unified email/password authentication uses Supabase Auth.
- Registration always creates a Client profile.
- Staff roles cannot be chosen during registration.
- Only Administrator assigns or changes staff roles.
- Authentication determines the role from the trusted database profile.

## 3. Centralized Server Authorization

Proposed server-only modules:

- `lib/auth/session.ts`
- `lib/auth/roles.ts`
- `lib/auth/authorization.ts`
- `lib/dal/*`
- `lib/services/*`

Proposed helpers:

- `requireAuthenticatedUser()`
- `requireRole()`
- `requireAdministrator()`
- `requireManager()`
- `requireInventory()`
- `requireClient()`
- `requireOwnedResource()`

These modules shall use `server-only` and shall not be imported by Client Components.

## 4. Server Action Requirements

Every sensitive Server Action shall:

1. Verify authenticated identity.
2. Load and validate trusted role.
3. Validate ownership and requested resource state.
4. Normalize and validate all input.
5. Reject client-submitted totals, role, financial status, and inventory quantities.
6. Call an authorized secure RPC or scoped DAL operation.
7. Revalidate only authorized routes.
8. Return minimal DTOs and actionable but non-sensitive errors.

## 5. Database Authorization

Secure functions shall:

- Validate `auth.uid()`.
- Validate role and ownership independently.
- Use `security definer` only when required.
- Set `search_path = ''` and fully qualify references.
- Revoke public/anon/unneeded execution grants.
- Use transaction locks for race-sensitive actions.
- Preserve append-only audit records.

## 6. RLS and Table Privileges

- Profiles: owner access plus approved administrative account scope.
- Packages: public active-package read; staff mutation scope TBD by confirmed ownership.
- Reservations: Client owner read/create; Manager operational read/update; Administrator oversight only.
- Reservation payments: Client owner access; Manager operational access; Administrator no verify/record access.
- Payment audit: append-only and role-scoped.
- Inquiries: public insert; owner/Manager operational access.
- Inventory: Inventory operational access; Manager approved allocation coordination; Administrator no stock mutation solely from Administrator role.

## 7. Storage Security

- Keep `payment-receipts` private.
- Preserve the 5 MB file limit.
- Proof formats: JPEG, PNG, WebP, PDF.
- Preserve private text acknowledgment support.
- Client uploads are restricted to owned paths.
- Manager can open proofs and generate acknowledgments.
- Administrator does not inherit Manager proof access.
- Inventory does not access financial proof or acknowledgments.
- Signed URLs expire after a short period.
- Server validates ownership, object existence, path, MIME type, and size.

## 8. Financial Security

- Reservation total is server-calculated.
- Pending/rejected payments do not count as received.
- Verified total determines ledger and balance status.
- Idempotency prevents duplicate submissions.
- Reservation locking prevents overpayment races.
- Historical receipts and audit records remain preserved.

## 9. Schedule and Inventory Security

- Approval operations are Manager-only.
- Inventory allocation is approved-event-only.
- Stock operations use database transactions and item locks.
- Reserved and consumed quantities are recorded separately.
- Historical stock movements cannot be deleted.

## 10. Migration Strategy

- No remote database changes before explicit approval.
- Additive timestamped migrations only.
- Never overwrite existing migrations or reset local/remote data.
- Preserve legacy columns/functions until verified.
- Preserve legacy role and payment-provider values during compatibility migration.
- RLS and direct RPC denial tests precede rollout.
- Production rollout requires backup, migration review, and explicit authorization.

## 11. Required Security Tests

1. Anonymous access denied.
2. Cross-owner profile/reservation/payment denial.
3. Administrator denied Manager approval/payment workflows.
4. Inventory denied payment proof access.
5. Client denied staff routes and Server Actions.
6. Direct unauthorized RPC denied.
7. Overpayment denied under concurrent verification.
8. Idempotent payment submission safe.
9. Invalid or mismatched storage path denied.
10. Audit update/delete denied.
11. Rejected/pending payments excluded from paid totals.
