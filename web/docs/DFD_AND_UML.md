# DFD and UML Design

## 1. DFD Context / Level 0

```mermaid
flowchart LR
    Visitor[Public Visitor]
    Client[Client]
    Manager[Manager]
    Inventory[Inventory]
    Admin[Administrator]

    Visitor -->|Browse package/menu/gallery; submit inquiry/booking| RP[Roberto's Place System]
    Client -->|Auth; profile; reservations; payments; inquiry| RP
    Manager -->|Schedule; approve/reject; payments; inquiries| RP
    Inventory -->|Stock; allocation; usage; returns| RP
    Admin -->|Users; roles; settings; reports; audit| RP

    RP -->|Public data; confirmation; own workspace data| Visitor
    RP -->|Own records; acknowledgments; status| Client
    RP -->|Operational records; audit; reports| Manager
    RP -->|Inventory records; availability; reports| Inventory
    RP -->|Global reports; account/audit data| Admin

    RP <--> DB[(Supabase PostgreSQL and RLS)]
    RP <--> Auth[(Supabase Auth)]
    RP <--> Storage[(Private/ public Supabase Storage)]
```

## 2. DFD Level 1

```mermaid
flowchart LR
    PVisitor[Public Visitor]
    PClient[Client]
    PManager[Manager]
    PInventory[Inventory]
    PAdmin[Administrator]

    P1[1.0 Public Website]
    P2[2.0 Identity and Authorization]
    P3[3.0 Reservation Management]
    P4[4.0 Payment Ledger]
    P5[5.0 Inquiry Management]
    P6[6.0 Inventory Operations]
    P7[7.0 Administration]
    P8[8.0 Reporting and Audit]

    DDB[(D1 Users and Profiles)]
    DPkg[(D2 Packages)]
    DRes[(D3 Reservations and Schedule)]
    DPay[(D4 Payments and Audit)]
    DInq[(D5 Inquiries and History)]
    DInv[(D6 Inventory and Movements)]

    PVisitor --> P1
    PClient --> P1
    P1 -->|Active package/menu/gallery/public inquiry| DB
    PVisitor --> P2
    PClient --> P2
    PManager --> P2
    PInventory --> P2
    PAdmin --> P2
    P2 <--> DDB

    PClient --> P3
    PManager --> P3
    P3 <--> DRes
    P3 <--> DPkg

    PClient --> P4
    PManager --> P4
    P4 <--> DPay
    P4 <--> DRes

    PVisitor --> P5
    PClient --> P5
    PManager --> P5
    P5 <--> DInq

    PManager --> P6
    PInventory --> P6
    P6 <--> DInv
    P6 <--> DRes

    PAdmin --> P7
    P7 <--> DDB
    P7 <--> DRes
    P7 <--> DPay

    PAdmin --> P8
    PManager --> P8
    PInventory --> P8
    PClient --> P8
    P8 <--> DDB
    P8 <--> DRes
    P8 <--> DPay
    P8 <--> DInv
    P8 <--> DInq
```

## 3. Use-Case Diagram

```mermaid
flowchart TB
    Visitor((Public Visitor))
    Client((Client))
    Manager((Manager))
    Inventory((Inventory))
    Admin((Administrator))

    subgraph Public
        UC1[Browse packages/menu/gallery]
        UC2[Submit inquiry]
        UC3[Create reservation]
    end
    subgraph ClientWorkspace[Client Workspace]
        UC4[View own reservations]
        UC5[Submit payment]
        UC6[View own payments and acknowledgment]
        UC7[Update own profile]
    end
    subgraph ManagerWorkspace[Manager Workspace]
        UC8[Review and approve/reject reservation]
        UC9[Confirm event duration]
        UC10[Verify/reject payment]
        UC11[Record in-person payment]
        UC12[Manage inquiries]
        UC13[Review operational reports]
    end
    subgraph InventoryWorkspace[Inventory Workspace]
        UC14[Manage inventory items]
        UC15[Receive/adjust stock]
        UC16[Allocate reservation inventory]
        UC17[Record usage and equipment returns]
        UC18[View inventory reports]
    end
    subgraph AdminWorkspace[Administrator Workspace]
        UC19[Manage staff roles]
        UC20[Activate/deactivate accounts]
        UC21[Configure approved settings]
        UC22[View global audit/reports]
    end

    Visitor --> UC1
    Visitor --> UC2
    Visitor --> UC3
    Client --> UC4
    Client --> UC5
    Client --> UC6
    Client --> UC7
    Manager --> UC8
    Manager --> UC9
    Manager --> UC10
    Manager --> UC11
    Manager --> UC12
    Manager --> UC13
    Inventory --> UC14
    Inventory --> UC15
    Inventory --> UC16
    Inventory --> UC17
    Inventory --> UC18
    Admin --> UC19
    Admin --> UC20
    Admin --> UC21
    Admin --> UC22
```

## 4. Reservation Activity Diagram

```mermaid
flowchart TD
    A[Client submits reservation] --> B[Validate auth and input]
    B --> C{Valid package, date, time, guests?}
    C -->|No| D[Return validation error]
    C -->|Yes| E[Server calculates package total]
    E --> F[Insert pending/unpaid reservation]
    F --> G[Manager reviews request]
    G --> H[Manager confirms end time]
    H --> I[Check approved timestamp overlaps]
    I --> J{Conflict exists?}
    J -->|Yes| K[Flag conflict for review]
    J -->|No| L[No conflict]
    K --> M{Manager decision}
    L --> M
    M -->|Reject| N[Store rejected status and reason]
    M -->|Approve| O[Store approved status and Manager actor]
    O --> P[Inventory becomes eligible to allocate]
    N --> Q[End]
    P --> Q
```

## 5. Payment Activity Diagram

```mermaid
flowchart TD
    A[Client selects payment] --> B[Validate ownership and payment method/type]
    B --> C{GCash or Maya?}
    C -->|Yes| D[Require private proof]
    C -->|No| E[Cash submission allowed]
    D --> F[Validate object, MIME, size, path]
    E --> G[Calculate server amount and remaining balance]
    F --> G
    G --> H{Valid and no overpayment?}
    H -->|No| I[Return error]
    H -->|Yes| J[Lock reservation/payment records]
    J --> K[Create pending verification with idempotency key]
    K --> L[Manager reviews payment/proof]
    L --> M{Decision}
    M -->|Reject| N[Store rejection and reason]
    M -->|Verify| O[Check remaining balance again]
    O --> P{Overpayment?}
    P -->|Yes| I
    P -->|No| Q[Store verified payment and acknowledgment metadata]
    Q --> R[Recalculate reservation paid balance]
    N --> R
```

## 6. Inventory Activity Diagram

```mermaid
flowchart TD
    A[Approved reservation requires inventory] --> B[Inventory opens item/reservation]
    B --> C{Item consumable or reusable?}
    C -->|Consumable| D[Check available quantity]
    C -->|Reusable| E[Check reusable available quantity]
    D --> F{Enough quantity?}
    E --> F
    F -->|No| G[Reject allocation and keep history]
    F -->|Yes| H[Lock item and reservation]
    H --> I[Create reserved allocation]
    I --> J[Event occurs]
    J --> K[Record actual consumption or checkout state]
    K --> L{Reusable event?}
    L -->|Yes| M[Record return/damage/loss/missing]
    L -->|No| N[Release reconciled reservation quantity]
    M --> O[Append movement/audit history]
    N --> O
    G --> P[End]
    O --> P
```

## 7. Inquiry Activity Diagram

```mermaid
flowchart TD
    A[Visitor or Client submits inquiry] --> B[Validate submitter and fields]
    B --> C{Database insert succeeds?}
    C -->|No| D[Show database failure, no success message]
    C -->|Yes| E[Store status New]
    E --> F[Manager reviews inquiry]
    F --> G[Update In Progress / Responded / Closed]
    G --> H[Append status-history record]
    H --> I{Assigned follow-up required?}
    I -->|Yes| J[Record assigned Manager/follow-up]
    I -->|No| K[End]
    J --> K
```

## 8. Reservation Sequence Diagram

```mermaid
sequenceDiagram
    actor C as Client
    participant UI as Next.js Client/UI
    participant SA as Server Action
    participant DAL as Server-only DAL
    participant RPC as Supabase RPC
    participant DB as PostgreSQL

    C->>UI: Submit reservation
    UI->>SA: createReservation(input)
    SA->>SA: Authenticate and validate input
    SA->>DAL: Create reservation DTO request
    DAL->>RPC: create_reservation(...)
    RPC->>DB: Lock package, validate active price
    DB-->>RPC: Package price
    RPC->>DB: Insert pending/unpaid reservation
    DB-->>RPC: Reservation ID
    RPC-->>DAL: Reservation ID
    DAL-->>SA: Minimal result
    SA-->>UI: Success or error
    UI-->>C: Pending reservation confirmation
```

## 9. Payment Verification Sequence Diagram

```mermaid
sequenceDiagram
    actor M as Manager
    participant UI as Manager Workspace
    participant SA as Server Action
    participant DAL as Server-only DAL
    participant RPC as Supabase RPC
    participant DB as PostgreSQL
    participant ST as Supabase Storage

    M->>UI: Open pending payment
    UI->>DAL: Request payment summary and proof path
    DAL->>RPC: Authorized read operation
    RPC->>DB: RLS and role validation
    DB-->>RPC: Payment/reservation summary
    RPC-->>ST: Return no direct proof; signed URL later
    ST-->>UI: Short-lived signed proof URL
    M->>UI: Verify/reject with reason
    UI->>SA: verifyReservationPayment(input)
    SA->>SA: Validate Manager role and reason
    SA->>RPC: verify_reservation_payment(...)
    RPC->>DB: Lock reservation/payment
    RPC->>DB: Prevent overpayment and update status
    RPC->>DB: Append payment audit record
    RPC-->>SA: Updated payment ID
    SA->>ST: Generate acknowledgment document if verified
    SA-->>UI: Success/error
```
