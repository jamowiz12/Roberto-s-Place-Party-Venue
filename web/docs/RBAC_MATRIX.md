# Four-Role RBAC Matrix

## Canonical Roles

| Role | Canonical Key | Workspace | Registration |
|---|---|---|---|
| Administrator | `administrator` | `/administrator` | Not self-selectable; assigned only by existing/authoritative Administrator workflow |
| Manager | `manager` | `/manager` | Staff-only assignment |
| Inventory | `inventory` | `/inventory` | Staff-only assignment |
| Client | `client` | `/client` | Default for every new registration |

Legacy `admin` and `customer` values shall be migration-mapped as:

- `admin` → `administrator`
- `customer` → `client`

The live database currently uses legacy values. This mapping is an additive migration strategy, not a runtime or schema change.

## Permission Matrix

Legend: **Full** = create/read/update as authorized; **Own** = own records only; **Review** = read operational scope; **No** = denied.

| Capability | Administrator | Manager | Inventory | Client |
|---|---:|---:|---:|---:|
| Public website | Full | Full | Full | Full |
| Unified login and account | Own | Own | Own | Own |
| Assign/change staff roles | Full | No | No | No |
| Activate/deactivate accounts | Full | No | No | No |
| View own profile | Own | Own | Own | Own |
| View global system activity | Full | No | No | No |
| View global reports | Full | No | No | No |
| Review system audit | Full | Operational | Operational | Own |
| Configure approved system settings | Full | Configurable/TBD | No | No |
| Create reservation | No* | No* | No* | Own |
| View reservation | Operational oversight | Operational | Allocation scope | Own |
| Approve/reject reservation | No | Full | No | No |
| Confirm event duration/end time | No | Full | No | No |
| View overlap flags | Review | Full | Review allocation conflict | Own event status |
| Record inventory reservation allocation | No | Coordinate/request | Full | No |
| View inventory | No | Operational availability | Full | No |
| Receive/adjust stock | No | TBD | Full | No |
| Record actual consumption | No | Coordinate/report | Full | No |
| Check out/return equipment | No | Coordinate/report | Full | No |
| Submit payment | No* | No* | No* | Own |
| View payment | Oversight with privacy controls | Full operational | No | Own |
| Verify/reject payment | No | Full | No | No |
| Record in-person payment | No | Full | No | No |
| Generate acknowledgment | No | Full | No | Own read |
| View payment proof | Oversight only if approved policy, otherwise No | Full operational | No | Own |
| Submit inquiry | Public | Own/assigned operational | No | Own |
| Review/update inquiries | No | Full | No | Own |
| Manage packages | TBD | Proposed responsibility | No | Public read |
| Manage menu | TBD | Proposed responsibility | No | Public read |
| Manage gallery | TBD | Proposed responsibility | No | Public read |
| Personal reports | No | No | No | Own |
| Staff reports | Full global | Operational | Inventory | No |

\* Public self-service reservation/payment submission is available to unauthenticated/public booking where authentication is required by the current implementation. Staff roles shall not use Client business Actions merely to gain Client privileges.

## Denied Administrator Inheritance

Administrator must not inherit:

- Reservation approval or rejection.
- Reservation duration confirmation unless separately assigned by a later approved role policy.
- Payment verification or rejection.
- In-person payment recording.
- Manager-only inquiry assignment or status transitions.
- Proof access solely because the user is a staff member, unless a separately approved Administrator oversight rule exists.

## Centralized Authorization Checks

All sensitive operations shall use server-only helpers conceptually equivalent to:

- `requireAuthenticatedUser()`
- `requireRole(role)`
- `requireAdministrator()`
- `requireManager()`
- `requireInventory()`
- `requireClient()`
- `requireOwnership(resource, userId)`

Database secure functions shall independently verify `auth.uid()` and role.

## Route Protection

- `/administrator/**` — Administrator only.
- `/manager/**` — Manager only.
- `/inventory/**` — Inventory only.
- `/client/**` — Client only.
- `/admin/**` — compatibility redirect to `/administrator/**`.
- `/profile/**` — compatibility redirect to `/client/**`.

Public routes shall remain outside role layouts.

## 3. Final Permission Layer

### Route access

| Route group | Administrator | Manager | Inventory | Client | Anonymous |
|---|---:|---:|---:|---:|---:|
| `/` and public marketing routes | Allowed | Allowed | Allowed | Allowed | Allowed |
| `/booking`, `/inquiry`, active package/menu/gallery reads | Allowed | Allowed | Allowed | Allowed | Conditional/allowed by page policy |
| `/administrator/**` | Allowed | Denied | Denied | Denied | Denied |
| `/manager/**` | Denied | Allowed | Denied | Denied | Denied |
| `/inventory/**` | Denied | Denied | Allowed | Denied | Denied |
| `/client/**` | Denied | Denied | Denied | Allowed | Denied |
| `/admin/**` compatibility | Redirect only | Redirect denied | Redirect denied | Redirect denied | Login redirect |
| `/profile/**` compatibility | Role redirect | Role redirect | Role redirect | Redirect `/client/**` | Login redirect |

### Server Action permissions

| Operation | Administrator | Manager | Inventory | Client |
|---|---:|---:|---:|---:|
| Account role assignment | Allowed | Denied | Denied | Denied |
| Account activation/deactivation | Allowed | Denied | Denied | Denied |
| Profile update | Own only | Own only | Own only | Own only |
| Reservation create | Denied as staff; public booking is a Client flow | Denied | Denied | Own |
| Reservation approve/reject | Denied | Allowed | Denied | Denied |
| Confirm event duration | Denied | Allowed | Denied | Denied |
| Payment submit | Denied as staff | Denied | Denied | Own |
| Payment verify/reject | Denied | Allowed | Denied | Denied |
| Payment record in person | Denied | Allowed | Denied | Denied |
| Acknowledgment generate | Denied | Allowed | Denied | Read-own only |
| Inquiry submit | Public flow or own Client | Own/assigned operations | Denied | Own |
| Inquiry status update | Denied | Allowed | Denied | Denied |
| Inventory movement/adjustment | Denied | Coordinate only | Allowed | Denied |
| Inventory allocation | Denied | Request/coordinate only | Allowed | Denied |
| Actual usage/return | Denied | Coordinate/report only | Allowed | Denied |

### Secure database function permissions

| Function category | Required caller role | Independent RPC checks |
|---|---|---|
| Reservation creation | `client` or public RPC/session policy as confirmed | Auth user, ownership, package, guest/date/time validations |
| Reservation approval/rejection | `manager` | Authenticated role, row lock, reason, existing status |
| Payment submission | `client` | Authenticated owner, balance, idempotency, proof, reservation state |
| Payment verification/rejection | `manager` | Authenticated role, row lock, reason, remaining balance |
| In-person payment record | `manager` | Authenticated role, reason, balance, idempotency |
| Acknowledgment linkage | `manager` | Verified payment, exact private path, actor scope |
| Inquiry insert/status update | Public/Client or Manager | Public insert validation; Manager role for status transitions |
| Inventory movement/allocation/usage | `inventory`; Manager coordination must end in Inventory approval only if policy defines it | Role, item, reservation status, available quantity, transaction lock |
| Role assignment/account status | `administrator` | Role, target account, audit reason, no privilege escalation |

Every function shall also reject caller role values that do not exactly match its expected canonical role.

### RLS policy design

- `profiles`: owner SELECT/limited UPDATE; Administrator role assignment must use controlled secure functions rather than direct role updates.
- `packages`: anon/authenticated SELECT active rows; package mutation policy TBD with confirmed package ownership.
- `reservations`: Client SELECT own; Manager SELECT operational scope and UPDATE only approved status/scheduling fields; Administrator oversight SELECT only if privacy scope permits.
- `reservation_payments`: Client SELECT own and submit via RPC; Manager operational SELECT/verification via RPC; Administrator denied verification/recording and direct mutations.
- `reservation_payment_audit`: append-only insert by secure functions, role-scoped read.
- `inquiries`: public insert only through validated RPC/action; Client SELECT own; Manager operational SELECT/update; Administrator no operational update solely by Administrator role.
- `inquiry_status_history`: append-only and role-scoped.
- inventory tables: Inventory full scoped operations; Manager allocation visibility only; Administrator no mutations unless separately approved.
- append-only audit tables: deny UPDATE and DELETE for authenticated roles.

### Private Storage permissions

| Object | Administrator | Manager | Inventory | Client |
|---|---:|---:|---:|---:|
| Own profile assets | N/A | N/A | N/A | Own |
| Own payment proofs | No | Read for review | No | Upload/read own |
| Own payment acknowledgments | Controlled oversight TBD | Read/generate | No | Read own |
| Public package/gallery assets | N/A | TBD | N/A | Read |

## 4. Explicit Administrator Inheritance Prevention

The following are denied as a matter of role design and shall be independently checked by Next.js, Server Actions, RPC functions, RLS, and storage policies:

- Administrator reservation approval/rejection.
- Administrator event-duration/schedule confirmation.
- Administrator payment verification/rejection.
- Administrator in-person payment recording.
- Administrator Manager payment-proof access inherited by staff role.
- Administrator Manager inquiry assignment/status mutation.
- Administrator inventory allocation/usage/movement unless a separate future requirement is approved.

Legacy database objects that continue to use `is_admin()` shall not make a legacy Admin role operationally equivalent to canonical Manager. Canonical role migration and function replacement/compatibility wrapping are mandatory before removing legacy grants.
