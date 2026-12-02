# System Architecture and Implementation Roadmap

## 1. Architecture Summary

The system is a Next.js modular monolith with one Supabase project and one PostgreSQL database.

```mermaid
flowchart TB
    Browser[Browser]
    Public[Public Route Group]
    Workspaces[Four Role Workspaces]
    Actions[Server Actions and Route Handlers]
    Auth[Server-only Authorization]
    DAL[Centralized Data Access Layer]
    Services[Feature Services]
    Validation[Validation Schemas]
    Supabase[(Supabase Auth/Postgres/Storage)]

    Browser --> Public
    Browser --> Workspaces
    Public --> Actions
    Workspaces --> Actions
    Actions --> Auth
    Actions --> Validation
    Auth --> DAL
    Validation --> DAL
    DAL --> Services
    Services --> Supabase
```

- Next.js owns routing, Server Components, Server Actions, route handlers, rendering, and caching.
- Supabase Auth owns identities and sessions.
- PostgreSQL owns data, constraints, transactions, secure functions, RLS, and append-only audit rules.
- Supabase Storage owns private proofs and acknowledgments.
- Browser components never calculate financial totals or inventory availability as source of truth.
- Layout and proxy guards improve UX but do not replace Action, RPC, and RLS authorization.

## 2. Public and Workspace Architecture

Public routes remain in a public route group with public Header/Footer. `/admin` redirects to `/administrator`, and `/profile` redirects to `/client`, preserving query parameters and relevant fragments.

- Administrator: dashboard, accounts, roles, activation/deactivation, approved settings, global reports, audit.
- Manager: reservations, scheduling, payment operations, inquiries, operational reports, proposed package/menu/gallery management.
- Inventory: categories, items, receiving, adjustments, movements, allocations, usage, equipment, returns, reports.
- Client: dashboard, profile, reservations, payments, acknowledgments, inquiries, personal reports.

Administrator shall not own reservation approval or payment verification.

## 3. Authentication and Authorization Flow

1. Browser authenticates through Supabase Auth.
2. Server reads `auth.uid()` and trusted `profiles.role`.
3. Server routes the user to the canonical workspace.
4. Layout/proxy performs UX routing only.
5. Each Server Action independently validates role, ownership, input, and state.
6. Secure RPC/DAL independently validates role and state.
7. PostgreSQL RLS prevents direct unauthorized access.

## 4. Server-only DAL and Services

Recommended modules:

- `lib/auth/session.ts`
- `lib/auth/roles.ts`
- `lib/auth/authorization.ts`
- `lib/dal/*`
- `lib/services/reservation-service.ts`
- `lib/services/payment-service.ts`
- `lib/services/inventory-service.ts`
- `lib/services/inquiry-service.ts`
- `lib/validations/*.ts`

DAL modules use `server-only`, accept validated inputs, call RPCs or narrowly scoped queries, and return minimal DTOs.

## 5. Validation and Error Handling

- Validate input at UI, Action, DAL, RPC, and database boundaries.
- Never accept browser-calculated totals or inventory quantities.
- Loading, empty, success, and error states are reusable components.
- Logs exclude credentials, proof content, secrets, and unnecessary personal data.
- Audit records preserve actor, old/new state, reason, and timestamp.

## 6. Storage Architecture

- `payment-receipts` remains private.
- Proof formats remain JPEG, PNG, WebP, PDF.
- Existing maximum remains 5 MB until approved otherwise.
- Acknowledgments remain private text/plain documents.
- Proof paths are owner-prefixed and exact-object verified.
- Signed URLs are short-lived and role/ownership checked by the server.

## 7. Proposed Folder Structure

```text
app/
  (public)/
    layout.tsx
    page.tsx
    packages/
    menu/
    gallery/
    booking/
    inquiry/
    login/
    register/
  (workspaces)/
    administrator/
    manager/
    inventory/
    client/
  actions/
  api/
  layout.tsx
  globals.css

components/
  shared/
  public/
  administrator/
  manager/
  inventory/
  client/

lib/
  supabase/
  auth/
  dal/
  services/
  validations/
  utils/

supabase/
  migrations/
  tests/
  migration-archive/
  documentation/
  snippets/

tests/
  unit/
  integration/
  e2e/

docs/
```

Existing route files remain compatibility targets until inspected and migrated individually.

## 8. Migration Dependency Design

1. Verify live schema and migration history.
2. Add canonical role compatibility and role-assignment history.
3. Replace or compatibility-wrap legacy authorization helpers.
4. Add scheduling timestamps and overlap helpers.
5. Add inquiry and status-history tables.
6. Add inventory and equipment structures.
7. Apply scoped RLS, grants, and storage policy hardening.
8. Add menu/gallery entities only after ownership/data decisions.
9. Run local integration and RLS tests.
10. Produce backup/release plan and obtain explicit production authorization.

Dependencies:

- Role migration precedes role-specific routes and RPC restrictions.
- Scheduling follows reservations and precedes overlap UI.
- Inventory depends on canonical reservation approval state and Inventory/Manager roles.
- Inquiry depends on canonical profiles/roles and optional Manager assignment.
- Storage hardening depends on payment/reservation ownership verification.
- Menu/gallery may proceed independently after ownership TBD resolution.

## 9. Implementation Roadmap

### Phase 4 — Shared foundation

Deliver: auth routing, server-only authorization, role DAL, route groups, shared UI.

Acceptance: each role reaches only its workspace; direct unauthorized Actions are denied.

### Phase 5 — Administrator

Deliver: account/role management, activation/deactivation, global overview, audit, approved settings.

Acceptance: Administrator cannot approve reservations or verify/record payments.

### Phase 6 — Manager

Deliver: reservation, scheduling, payment, inquiry, and operational workspace.

Acceptance: only Manager approval/payment RPCs succeed; reasons and audit actor are recorded.

### Phase 7 — Inventory

Deliver: stock, movements, allocations, usage, equipment return/damage workflow.

Acceptance: approved reservations only allocate stock; race and over-allocation attempts are denied.

### Phase 8 — Client

Deliver: `/client` workspace and `/profile` compatibility.

Acceptance: Client accesses only owned reservations, payments, inquiries, and acknowledgments.

### Phase 9 — Public integration

Deliver: public layouts and functional menu/gallery/inquiry/booking compatibility.

Acceptance: public routes remain available independently of authentication.

### Phase 10 — Integration/security

Deliver: Vitest/RTL/Playwright/Supabase RLS tests, lint, typecheck, and build.

Acceptance: role, financial, inventory, storage, and direct-access test suites pass.

### Phase 11 — Documentation/deployment

Deliver: migration guide, backup/recovery guide, UAT, manuals, and handover.

Acceptance: explicit local/staging migration and production deployment approval gates.

## 10. High-Risk Features

1. Legacy role migration and removal of Administrator operational privileges.
2. Payment verification and overpayment race behavior.
3. Private proof/acknowledgment storage policies.
4. Reservation timezone and overlap behavior; venue timezone TBD.
5. Inventory concurrency and reconciliation.
6. Historical package snapshots and legacy receipt coexistence.
7. Equipment migration, units, recipes, and opening stock; TBD.

## 11. Integration Checkpoints

- CP1: role routing/direct authorization.
- CP2: reservation creation/scheduling/overlap.
- CP3: payment submission/verification/acknowledgment/balance.
- CP4: inventory allocation/concurrency/return.
- CP5: inquiry persistence/status history.
- CP6: RLS/storage test suite.
- CP7: build, lint, typecheck, UAT.
- CP8: explicit migration/deployment approval.
