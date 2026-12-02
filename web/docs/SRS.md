# Software Requirements Specification

## 1. Document Control

- Project: Roberto's Place Party Venue & Catering Management System
- Phase: 2 — Requirements and SRS
- Status: Approved audit, pending implementation approval
- Stack: Next.js 16.4.6, React 19.3.0, TypeScript, Supabase, PostgreSQL 17
- Scope: Existing web application and additive future database/workspace evolution

This document defines requirements only. It does not authorize source-code changes, database changes, migrations, or deployment.

## 2. Purpose and Objectives

The system shall manage public venue and catering information, customer reservations, staff operations, inquiries, payments, inventory, reports, and role-based workspaces for Roberto's Place.

Primary objectives:

1. Preserve existing customers, packages, reservations, payments, audit records, backups, migrations, and public features.
2. Provide exactly four roles: Administrator, Manager, Inventory, and Client.
3. Enforce role and ownership permissions on the server and in PostgreSQL RLS.
4. Preserve financial and inventory audit history.
5. Keep public marketing pages independent of authenticated workspaces.
6. Use Supabase as the sole application database and authentication/storage platform.

## 3. System Scope

### 3.1 In Scope

- Public homepage, package, menu, gallery, booking, inquiry, login, and registration pages.
- Client workspace for profile, reservations, payments, inquiries, acknowledgments, and personal reports.
- Administrator workspace for accounts, role assignment, activation, system settings, audit logs, and global reports.
- Manager workspace for reservations, scheduling, payments, inquiries, and proposed package/menu/gallery operations.
- Inventory workspace for categories, items, stock movements, allocations, usage, returns, and reports.
- Private Supabase Storage documents.
- Additive PostgreSQL migrations and RLS.

### 3.2 Out of Scope Without Later Approval

- Online payment gateways.
- A second backend or database.
- Importing or creating any supplier, recipe, unit, or inventory business data not confirmed by the business.
- Automatic reservation approval.
- Automatic payment verification.
- Administrator approval or payment-verification privileges.
- Equipment setup/cleanup buffer rules.
- Schedule override rules.
- Package/menu/gallery ownership between Manager and Administrator until confirmed.

## 4. Actors

- Public Visitor
- Client
- Inventory
- Manager
- Administrator
- Supabase Auth
- PostgreSQL database engine

## 5. Functional Requirements

### 5.1 Authentication and Account Lifecycle

- FR-AUTH-01: The system shall provide unified email/password authentication.
- FR-AUTH-02: New registrations shall always create the Client role in the trusted database profile.
- FR-AUTH-03: Clients shall not select a staff role during registration.
- FR-AUTH-04: The server shall determine role from the database profile, never browser input.
- FR-AUTH-05: Successful authentication shall route Administrator to `/administrator`, Manager to `/manager`, Inventory to `/inventory`, and Client to `/client`.
- FR-AUTH-06: `/admin` shall redirect to `/administrator` while preserving query parameters and fragments.
- FR-AUTH-07: `/profile` shall redirect to `/client` while preserving query parameters and reservation/payment links.
- FR-AUTH-08: Only Administrator shall assign or change staff roles.
- FR-AUTH-09: Administrator shall activate/deactivate accounts without granting Manager operational privileges.
- FR-AUTH-10: Every sensitive Server Action shall independently authenticate and authorize.
- FR-AUTH-11: Next.js layouts and proxy middleware shall not be the sole authorization mechanism.

### 5.2 Public Website

- FR-PUB-01: Public pages shall remain available without authentication.
- FR-PUB-02: Public package browsing shall use active package records.
- FR-PUB-03: Public menu filters shall work and shall have an empty state.
- FR-PUB-04: Public gallery filters shall work and shall have an empty state.
- FR-PUB-05: Public booking shall remain usable.
- FR-PUB-06: Public inquiry submission shall create a persistent database record or clearly report failure.
- FR-PUB-07: Public pricing and currency text shall use consistent PHP peso formatting.
- FR-PUB-08: Public navigation shall not be inherited by role workspaces.

### 5.3 Client Workspace

- FR-CLIENT-01: Clients shall view only their own profile, reservations, payments, acknowledgments, inquiries, and reports.
- FR-CLIENT-02: Clients shall create reservations.
- FR-CLIENT-03: Clients shall view reservation history and details.
- FR-CLIENT-04: Clients shall submit payment requests for their own reservations.
- FR-CLIENT-05: Clients shall view payment status and remaining balance.
- FR-CLIENT-06: Clients shall access only their own verified payment acknowledgments.
- FR-CLIENT-07: Clients shall submit and review their own inquiries.
- FR-CLIENT-08: Clients shall edit allowed profile fields.

### 5.4 Administrator Workspace

- FR-ADMIN-01: Administrator shall view system activity and global operational summaries.
- FR-ADMIN-02: Administrator shall create or authorize staff accounts through an approved secure workflow.
- FR-ADMIN-03: Administrator shall assign and change the Administrator, Manager, Inventory, and Client roles.
- FR-ADMIN-04: Administrator shall activate/deactivate accounts.
- FR-ADMIN-05: Administrator shall review append-only audit records.
- FR-ADMIN-06: Administrator shall view global reports within data-privacy boundaries.
- FR-ADMIN-07: Administrator shall configure approved system-wide settings.
- FR-ADMIN-08: Administrator shall not approve or reject reservations.
- FR-ADMIN-09: Administrator shall not verify or reject customer payments.
- FR-ADMIN-10: Administrator shall not record an operational payment except if a later approved role migration explicitly permits it, not inherited from legacy behavior.

### 5.5 Manager Workspace

- FR-MGR-01: Manager shall view pending reservation requests.
- FR-MGR-02: Manager shall view requested date, start time, duration, guest count, package, and event details.
- FR-MGR-03: Manager shall confirm duration and end time for an event.
- FR-MGR-04: Manager shall receive overlap flags but shall not be forced to reject overlapping requests automatically.
- FR-MGR-05: Only Manager shall approve or reject reservations.
- FR-MGR-06: Every rejection shall store a recorded reason and actor.
- FR-MGR-07: Manager shall view approved and completed events.
- FR-MGR-08: Manager shall review pending payments and secure proofs.
- FR-MGR-09: Manager shall verify or reject payments with a reason.
- FR-MGR-10: Manager shall record in-person Cash, GCash, and Maya payments.
- FR-MGR-11: Manager-recorded payments shall require an audit reason and preserve actual Manager identity.
- FR-MGR-12: Manager shall generate and securely store payment acknowledgments.
- FR-MGR-13: Manager shall review payment audit history and balances.
- FR-MGR-14: Manager shall manage inquiry status and follow-up history.
- FR-MGR-15: Package, menu, and gallery ownership remains configurable until the business confirms ownership.

### 5.6 Inventory Workspace

- FR-INV-01: Inventory shall manage inventory categories and items.
- FR-INV-02: Each item shall distinguish consumable or reusable equipment behavior.
- FR-INV-03: Stock receipt and adjustment actions shall create append-only movement records.
- FR-INV-04: Stock movements shall store quantities and reasons.
- FR-INV-05: Approved events may reserve inventory quantities.
- FR-INV-06: Pending events shall not reserve confirmed inventory.
- FR-INV-07: Reserved and consumed quantities shall be stored separately.
- FR-INV-08: The system shall prevent allocations beyond currently available quantities.
- FR-INV-09: Allocation and stock operations shall use database transactions and locking.
- FR-INV-10: Actual consumable usage shall be recorded after an event.
- FR-INV-11: Reusable equipment shall support checkout, allocation, return, damage, loss, and missing states.
- FR-INV-12: Historical inventory transactions shall not be deleted.
- FR-INV-13: Inventory shall generate low-stock and operational reports.
- FR-INV-14: Inventory shall not access payment proofs or acknowledgments.

### 5.7 Reports and Audit

- FR-RPT-01: Administrator, Manager, Inventory, and Client shall receive role-scoped reports.
- FR-RPT-02: Operational audit records shall identify actors and timestamps.
- FR-RPT-03: Payment and reservation history shall be non-destructive.
- FR-RPT-04: Reports shall not expose data outside the actor's authorized scope.

## 6. Nonfunctional Requirements

- NFR-SEC-01: Supabase RLS shall protect sensitive tables and storage objects.
- NFR-SEC-02: Authorization shall be enforced independently in Server Actions and secure database functions.
- NFR-SEC-03: Service-role credentials shall never be used in browser code or stored in public environment variables.
- NFR-SEC-04: Payment proofs and acknowledgments shall remain private and be opened only by short-lived signed URLs.
- NFR-SEC-05: Role values shall be validated by database constraints or enumerations as applicable.
- NFR-PERF-01: Normal form submissions shall return a user-visible result within TBD service targets.
- NFR-REL-01: Database financial and inventory operations shall be atomic and retry-safe.
- NFR-AV-01: Storage and database recovery shall preserve historical records.
- NFR-USA-01: Interfaces shall be responsive on desktop, tablet, and mobile.
- NFR-USA-02: Reusable forms, tables, filters, dialogs, status badges, loading states, empty states, and notifications shall follow a consistent design system.
- NFR-USA-03: Forms and controls shall support keyboard navigation and accessible labels.
- NFR-CMP-01: Booking, payment, and navigation behavior shall work across supported modern browsers.
- NFR-MAIN-01: Application logic shall use feature-oriented modules and a centralized server-only DAL.
- NFR-OBS-01: Failed sensitive operations shall produce actionable logs without exposing credentials or customer secrets.
- NFR-QUAL-01: ISO/IEC 25010:2023 may be used as a software-quality reference for security, maintainability, reliability, usability, and performance.

## 7. External Interfaces

- EI-01: Supabase Auth shall manage identities and sessions.
- EI-02: Supabase PostgreSQL shall provide application data and authorization functions.
- EI-03: Supabase Storage shall store private payment proofs and acknowledgments.
- EI-04: Next.js Server Components, Server Actions, and route handlers shall enforce server-side boundaries.
- EI-05: No external online payment service shall be integrated.

## 8. Data Protection and Privacy

- DP-01: A Client's personal, reservation, payment, inquiry, and acknowledgment data shall be isolated by ownership.
- DP-02: Manager shall access operational records but shall not have Administrator account-role privileges.
- DP-03: Inventory shall not access payment data.
- DP-04: Administrator shall receive oversight data without inheriting Manager-only operational actions.
- DP-05: Audit retention shall preserve historical attribution and reasons.

## 9. Acceptance Criteria Summary

1. Exactly four database roles are supported and mapped to four workspaces.
2. Direct unauthorized Server Actions and database calls are denied.
3. Clients cannot alter role or financial records.
4. Only Managers approve reservations and verify or record payments.
5. Existing records remain available after additive migrations.
6. Time overlap and payment/stock race conditions are tested.
7. Inquiry submissions persist or display database failures accurately.
8. Public pages remain available independently of authentication.
9. The application passes type checking and relevant lint/test/build milestones.
