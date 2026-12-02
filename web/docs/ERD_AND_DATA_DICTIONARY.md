# Proposed ERD and Data Dictionary

## 1. Existing Preserved Entities

### `auth.users`

Supabase-managed identity data. Application foreign keys reference this identity for active records.

### `public.profiles`

Existing profile entity.

| Column | Existing Type | Required | Purpose |
|---|---|---:|---|
| `id` | uuid | Yes | Primary key and auth user reference |
| `full_name` | text | No | Display name |
| `phone` | text | No | Contact number |
| `role` | text | Yes | Legacy `admin`/`customer`, migration target to four canonical roles |
| `created_at` | timestamptz | Yes | Account profile creation timestamp |

### `public.packages`

| Column | Existing Type | Required | Purpose |
|---|---|---:|---|
| `id` | bigint | Yes | Package identifier |
| `name` | text | Yes | Package name |
| `description` | text | No | Public description |
| `price_per_person` | numeric(10,2) | No | Active package calculation source |
| `inclusions` | jsonb | Yes | Existing inclusion snapshot data |
| `active` | boolean | Yes | Public and booking availability |

### `public.reservations`

| Column | Existing Type | Required | Purpose |
|---|---|---:|---|
| `id` | bigint | Yes | Reservation identifier |
| `user_id` | uuid | Yes | Owning Client |
| `package_id` | bigint | No | Package reference |
| `event_type` | text | No | Event category/name |
| `event_date` | date | No | Legacy requested date |
| `event_time` | text | No | Legacy requested start time |
| `guest_count` | integer | Yes | Number of guests |
| `selected_items` | jsonb | Yes | Existing selection snapshot |
| `equipment` | jsonb | Yes | Existing equipment snapshot |
| `total` | numeric(10,2) | Yes | Server-calculated total |
| `status` | text | Yes | Pending/approved/rejected plus later lifecycle values |
| `payment_status` | text | Yes | Ledger-derived legacy state |
| `receipt_url` | text | No | Legacy private receipt path |
| `created_at` | timestamptz | Yes | Creation timestamp |

### `public.reservation_payments`

| Column | Existing Type | Required | Purpose |
|---|---|---:|---|
| `id` | bigint | Yes | Payment identifier |
| `reservation_id` | bigint | Yes | Related reservation |
| `customer_id` | uuid | Yes | Owning Customer |
| `amount` | numeric(10,2) | Yes | Submitted/verified amount |
| `payment_method` | text | Yes | Cash/GCash/Maya |
| `payment_provider` | text | Yes | Legacy `manual`/`paymongo` compatibility |
| `provider_reference` | text | No | Legacy provider reference |
| `payment_type` | text | Yes | Down/full/balance |
| `status` | text | Yes | Pending/verified/rejected |
| `receipt_path` | text | No | Private proof path |
| `reference_number` | text | No | Manual reference |
| `acknowledgment_reference` | text | No | Unique acknowledgment identifier |
| `acknowledgment_path` | text | No | Private acknowledgment path |
| `request_key` | uuid | Yes | Idempotency key |
| `verified_by` | uuid | Conditional | Actual verifier |
| `verified_at` | timestamptz | Conditional | Verification timestamp |
| `created_at` | timestamptz | Yes | Submission timestamp |

### `public.reservation_payment_audit`

Append-only historical audit entity for payment submissions, decisions, acknowledgments, and legacy actions.

## 2. Proposed Additive Entities

Names below are proposed and shall be finalized by migration review. No migration is being created in this phase.

### Role and Account Governance

- `role_assignments` is optional if role migration remains in `profiles.role`; a separate history table is preferred for auditability.
- `account_status_history` is recommended for activation/deactivation history.

### Scheduling

- Add `event_start_at timestamptz` to `reservations` or a schedule child table.
- Add `event_end_at timestamptz` to preserve confirmed duration.
- Add `schedule_conflict_reviewed_at`, `schedule_conflict_override_*` only if approved.
- Add `reservation_status_history` for append-only lifecycle audit.

Timezone design:

- Store canonical UTC in timestamptz.
- Configure venue timezone explicitly, currently TBD.
- Preserve requested date/start text only for compatibility where required.

### Inquiries

- `inquiries`
- `inquiry_status_history`

Core proposed fields:

| Entity | Field | Proposed Purpose |
|---|---|---|
| inquiries | `id`, `submitter_user_id nullable`, `full_name`, `email`, `contact_number nullable`, `event_type`, `message`, `status`, `assigned_manager_id nullable`, `created_at`, `updated_at` | Persistent customer inquiry |
| inquiry_status_history | `id`, `inquiry_id`, `actor_id`, `previous_status`, `new_status`, `reason nullable`, `created_at` | Append-only status history |

### Menu and Gallery

Only additive entities if business ownership is confirmed:

- `menu_categories`, `menu_items`
- `gallery_categories`, `gallery_items`

No seed values, recipe quantities, or official photography are assumed.

### Inventory

- `inventory_categories`
- `inventory_items`
- `stock_movements`
- `reservation_inventory_allocations`
- `reservation_inventory_usage`
- `equipment_records`
- `equipment_returns`
- `equipment_damage_records`
- `operational_audit_logs`

Core proposed fields:

| Entity | Key Fields |
|---|---|
| inventory_categories | id, name, active, timestamps |
| inventory_items | id, category_id, name, item_type (`consumable`/`equipment` expected; final enum TBD), unit TBD, on_hand_quantity, low_stock_threshold TBD, active, timestamps |
| stock_movements | id, item_id, movement_type TBD, quantity, reason, actor_id, reference_type/reference_id, created_at |
| reservation_inventory_allocations | id, reservation_id, item_id, reserved_quantity, allocated_by, status TBD, created_at |
| reservation_inventory_usage | id, reservation_id, item_id, consumed_quantity, recorded_by, reason, recorded_at |
| equipment_records | id, inventory_item_id, identifier/label TBD, status TBD, timestamps |
| equipment_returns | id, allocation_id/equipment_record_id, returned_quantity/status, returned_by, damage/loss/missing fields TBD, reason, returned_at |

## 3. Proposed Relationships

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : has
    PROFILES ||--o{ RESERVATIONS : owns
    PACKAGES ||--o{ RESERVATIONS : selected_by

    RESERVATIONS ||--o{ RESERVATION_PAYMENTS : has
    AUTH_USERS ||--o{ RESERVATION_PAYMENTS : customer
    RESERVATION_PAYMENTS ||--o{ RESERVATION_PAYMENT_AUDIT : audited_by

    RESERVATIONS ||--o{ INQUIRIES : may_reference
    PROFILES ||--o{ INQUIRIES : submits_or_manages
    INQUIRIES ||--o{ INQUIRY_STATUS_HISTORY : has

    INVENTORY_CATEGORIES ||--o{ INVENTORY_ITEMS : contains
    INVENTORY_ITEMS ||--o{ STOCK_MOVEMENTS : moved_by
    INVENTORY_ITEMS ||--o{ RESERVATION_INVENTORY_ALLOCATIONS : allocated_for
    RESERVATIONS ||--o{ RESERVATION_INVENTORY_ALLOCATIONS : reserves
    RESERVATIONS ||--o{ RESERVATION_INVENTORY_USAGE : consumes
    INVENTORY_ITEMS ||--o{ RESERVATION_INVENTORY_USAGE : consumed

    INVENTORY_ITEMS ||--o{ EQUIPMENT_RECORDS : identifies
    RESERVATION_INVENTORY_ALLOCATIONS ||--o{ EQUIPMENT_RETURNS : returned_by
```

## 4. Existing Constraints and Compatibility

- Preserve reservation and financial foreign keys and restrict destructive deletion.
- Preserve legacy `payment_provider` values `manual` and `paymongo` until safely verified.
- Preserve historical `admin_recorded` audit actions.
- Preserve legacy `receipt_url` and the 5 MB private storage bucket support.
- Preserve payment proof formats JPEG, PNG, WebP, PDF.
- Preserve acknowledgment private text/plain support.
- Reservation guest count and package/price validation remain server-side requirements.

## 5. Proposed Indexes

- Reservations: owner, status, event date/time/start timestamps, created timestamp.
- Payments: reservation, customer, status, request key, created timestamp.
- Payment audit: payment, reservation, actor, created timestamp.
- Inquiries: status, assigned Manager, email, created timestamp.
- Inventory items: category, item type, active, low-stock fields.
- Stock movements: item, created timestamp, reference.
- Allocations: reservation, item, status.
- Usage: reservation, item, recorded timestamp.

## 6. Proposed Transaction and Locking Requirements

- Reservation creation locks package row and computes total in one transaction/RPC.
- Approval locks reservation and checks schedule overlap and allocation eligibility.
- Payment submission locks reservation and payment records, checks balance, and creates idempotent payment.
- Verification locks reservation and payment records to prevent race overpayment.
- Allocation locks item and approved reservation; available quantity check occurs in the same transaction.
- Stock movement locks item and writes append-only movement.

## 7. Migration Principles

- Additive timestamped migrations only.
- Never overwrite or edit existing migrations.
- Never reset or recreate existing database objects.
- Never remove legacy columns/functions until records and calls are verified.
- Add constraints with compatibility steps if live historical values conflict.
- Backfill canonical roles with explicit legacy mapping and verification queries.
- Provide local tests, RLS tests, and rollback/compensation documentation before remote use.

## 8. Final ERD Design

### Existing tables — preserve unchanged where possible

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : has
    PACKAGES ||--o{ RESERVATIONS : "selected as package"
    AUTH_USERS ||--o{ RESERVATIONS : "owns"
    RESERVATIONS ||--o{ RESERVATION_PAYMENTS : "has ledger"
    AUTH_USERS ||--o{ RESERVATION_PAYMENTS : "customer pays"
    RESERVATIONS ||--o{ RESERVATION_PAYMENT_AUDIT : "has legacy and payment audit"
    RESERVATION_PAYMENTS ||--o{ RESERVATION_PAYMENT_AUDIT : "may be audited"

    AUTH_USERS {
        uuid id PK
    }
    PROFILES {
        uuid id PK_FK
        text role
        text full_name
        text phone
        timestamptz created_at
    }
    PACKAGES {
        bigint id PK
        text name
        numeric price_per_person
        jsonb inclusions
        boolean active
    }
    RESERVATIONS {
        bigint id PK
        uuid user_id FK
        bigint package_id FK
        text event_type
        date event_date
        text event_time
        integer guest_count
        jsonb selected_items
        jsonb equipment
        numeric total
        text status
        text payment_status
        text receipt_url
        timestamptz created_at
    }
    RESERVATION_PAYMENTS {
        bigint id PK
        bigint reservation_id FK
        uuid customer_id FK
        numeric amount
        text payment_method
        text payment_provider
        text payment_type
        text status
        text receipt_path
        uuid request_key UK
        uuid verified_by
        timestamptz verified_at
    }
    RESERVATION_PAYMENT_AUDIT {
        bigint id PK
        bigint payment_id FK_NULLABLE
        bigint reservation_id FK
        uuid actor_id
        text action
        jsonb previous_value
        jsonb new_value
        text reason
        timestamptz created_at
    }
```

### Proposed additive tables

```mermaid
erDiagram
    PROFILES ||--o{ ROLE_ASSIGNMENTS : "historically assigned"
    PROFILES ||--o{ ACCOUNT_STATUS_HISTORY : "has status history"

    RESERVATIONS ||--o{ RESERVATION_STATUS_HISTORY : "has lifecycle history"
    RESERVATIONS ||--o{ RESERVATION_INVENTORY_ALLOCATIONS : "allocates"
    RESERVATIONS ||--o{ RESERVATION_INVENTORY_USAGE : "records usage"

    INQUIRIES ||--o{ INQUIRY_STATUS_HISTORY : "has status history"
    PROFILES ||--o{ INQUIRIES : "submits or manages"

    INVENTORY_CATEGORIES ||--o{ INVENTORY_ITEMS : "contains"
    INVENTORY_ITEMS ||--o{ STOCK_MOVEMENTS : "has"
    INVENTORY_ITEMS ||--o{ RESERVATION_INVENTORY_ALLOCATIONS : "reserved for"
    INVENTORY_ITEMS ||--o{ RESERVATION_INVENTORY_USAGE : "consumed from"
    INVENTORY_ITEMS ||--o{ EQUIPMENT_RECORDS : "has reusable units"
    RESERVATION_INVENTORY_ALLOCATIONS ||--o{ EQUIPMENT_RETURNS : "has returns"

    RESERVATIONS {
        bigint id PK
        timestamptz event_start_at
        timestamptz event_end_at
        text scheduling_status
    }
    ROLE_ASSIGNMENTS {
        bigint id PK
        uuid profile_id FK
        uuid assigned_by FK
        text previous_role
        text new_role
        timestamptz created_at
    }
    ACCOUNT_STATUS_HISTORY {
        bigint id PK
        uuid profile_id FK
        uuid actor_id FK
        boolean active
        text reason
        timestamptz created_at
    }
    RESERVATION_STATUS_HISTORY {
        bigint id PK
        bigint reservation_id FK
        uuid actor_id FK
        text previous_status
        text new_status
        text reason
        timestamptz created_at
    }
    INQUIRIES {
        bigint id PK
        uuid submitter_user_id FK_NULLABLE
        text full_name
        text email
        text contact_number
        text event_type
        text message
        text status
        uuid assigned_manager_id FK_NULLABLE
        timestamptz created_at
        timestamptz updated_at
    }
    INQUIRY_STATUS_HISTORY {
        bigint id PK
        bigint inquiry_id FK
        uuid actor_id FK
        text previous_status
        text new_status
        text reason
        timestamptz created_at
    }
    INVENTORY_CATEGORIES {
        bigint id PK
        text name
        boolean active
    }
    INVENTORY_ITEMS {
        bigint id PK
        bigint category_id FK
        text name
        text item_type
        text unit
        numeric on_hand_quantity
        numeric low_stock_threshold
        boolean active
    }
    STOCK_MOVEMENTS {
        bigint id PK
        bigint item_id FK
        text movement_type
        numeric quantity
        text reason
        uuid actor_id FK
        text reference_type
        bigint reference_id
        timestamptz created_at
    }
    RESERVATION_INVENTORY_ALLOCATIONS {
        bigint id PK
        bigint reservation_id FK
        bigint item_id FK
        numeric reserved_quantity
        uuid allocated_by FK
        text status
        timestamptz created_at
    }
    RESERVATION_INVENTORY_USAGE {
        bigint id PK
        bigint reservation_id FK
        bigint item_id FK
        numeric consumed_quantity
        uuid recorded_by FK
        text reason
        timestamptz recorded_at
    }
    EQUIPMENT_RECORDS {
        bigint id PK
        bigint inventory_item_id FK
        text identifier
        text status
        timestamptz created_at
    }
    EQUIPMENT_RETURNS {
        bigint id PK
        bigint allocation_id FK
        text status
        numeric returned_quantity
        numeric damaged_quantity
        numeric missing_quantity
        uuid returned_by FK
        text reason
        timestamptz returned_at
    }
```

### Cardinality decisions

- `auth.users` 1-to-1 `profiles`.
- `packages` 1-to-many `reservations`; package historical selection remains a reservation snapshot.
- `auth.users` 1-to-many reservations/payments for the Client scope.
- `reservations` 1-to-many payments and payment audit records.
- `reservation_payments` 0-to-many audit rows; every audit row is append-only.
- `reservations` 0-to-many inventory allocations and usage rows.
- `inventory_categories` 1-to-many `inventory_items`.
- `inventory_items` 1-to-many stock movements, allocations, usage, and equipment records.
- `inquiries` 1-to-many status-history rows.
- Proposed fields marked `TBD` remain nullable or are excluded until a confirmed migration design.

### Historical preservation rules

- Do not delete reservation, package snapshot, payment, payment audit, or stock movement rows.
- Use append-only audit/status-history tables and reversing stock movements.
- Preserve legacy `event_date`, `event_time`, `receipt_url`, `payment_provider`, and `admin_recorded` records.
- Canonical role migration maps `admin` to `administrator` and `customer` to `client` without rewriting audit actor identity.
