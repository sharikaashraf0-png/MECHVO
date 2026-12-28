# Database Explanation

## Implementation status: Not Implemented

The current project has no PostgreSQL configuration, database credentials, migrations, table definitions, or connection code. Every table below is a **planned example schema**, not a table that exists today. Names and fields may change after requirements are finalized.

The frontend booking request demo keeps its submitted sample in browser `localStorage` so it can appear in My Bookings on the same browser. Browser storage is not a relational database and does not change the implementation status below.

The Customer Profile demo also stores changed sample profile fields in browser `localStorage`. Neither browser-stored profile data nor booking samples exist in PostgreSQL today.

The Customer Notifications demo stores only sample message read/unread states in browser `localStorage`. The messages themselves are fixed frontend examples; automatic notifications are not connected or saved to PostgreSQL.

The Rental Price Estimator reads sample equipment rates from frontend JavaScript and calculates totals in the browser. Estimates are not stored in PostgreSQL.

The Payments & Invoices page uses fixed sample records associated with sample bookings. Invoice previews can be printed or saved as a PDF from the browser, but no payment transaction or invoice record is written to PostgreSQL.

The Customer Documents library also creates sample metadata and printable/text previews in the frontend. It does not upload or store real files in PostgreSQL and does not generate signed legal agreements.

The Help & Support form keeps demo requests in page state and may store them in this browser's `localStorage`. There is no support-request table, API, or PostgreSQL save yet. Contact details and example request history are sample content.

## Planned tables

| Table | Example purpose | Example fields |
|---|---|---|
| `users` | Shared login identity and role | `id`, `name`, `email`, `password_hash`, `role`, `created_at` |
| `customers` | Customer-specific contact/company data | `id`, `user_id`, `company_name`, `phone`, `address` |
| `equipment` | Machines available for rental | `id`, `name`, `category`, `model`, `daily_rate`, `status` |
| `bookings` | Customer request and rental dates | `id`, `customer_id`, `equipment_id`, `start_date`, `end_date`, `status` |
| `contracts` | Accepted rental terms | `id`, `booking_id`, `contract_number`, `signed_at`, `status` |
| `payments` | Amounts due and payment status | `id`, `booking_id`, `amount`, `currency`, `status`, `paid_at` |
| `maintenance_records` | Inspection, service, or repair history | `id`, `equipment_id`, `reported_at`, `description`, `status`, `cost` |
| `equipment_images` | Paths/URLs and image metadata | `id`, `equipment_id`, `image_url`, `is_primary` |

All tables and fields listed here are **Not Implemented**.

## Planned relationships

```mermaid
erDiagram
  USERS ||--o| CUSTOMERS : "may have profile"
  CUSTOMERS ||--o{ BOOKINGS : requests
  EQUIPMENT ||--o{ BOOKINGS : reserved_for
  BOOKINGS ||--o| CONTRACTS : may_create
  BOOKINGS ||--o{ PAYMENTS : may_have
  EQUIPMENT ||--o{ MAINTENANCE_RECORDS : serviced_by
  EQUIPMENT ||--o{ EQUIPMENT_IMAGES : shown_with
```

`||` means one, and `o{` means zero or many. For example, one customer may make many bookings. Whether each booking can include multiple machines is a design decision; if yes, a separate booking-items table may be needed.

## Keys in simple English

- A **primary key** uniquely identifies a row, for example `equipment.id`.
- A **foreign key** points to a related row, for example `bookings.customer_id` points to a customer.
- A **unique constraint** could prevent two accounts from using the same email.
- A **check constraint** could prevent a negative rental price.

These are design ideas only until a schema and migrations are implemented.

## Why use relationships?

The database can store an equipment record once and let many bookings refer to it by ID. This avoids repeating all machine details in every booking and makes updates easier. The backend should still check date overlap and booking status; a database relationship alone does not guarantee that a machine is available.


Admin Booking Management uses its own browser-local sample records. Its approval status, rejection reason, equipment assignment, and sample event history are not stored in PostgreSQL. A future implementation would need booking, status-history, and equipment-assignment persistence with server-side validation.

Quotation Management keeps example quotes in browser `localStorage`; there is no PostgreSQL quotation table. The customer/equipment dropdowns use the existing sample lists, but that does not establish database relationships. Persisted quote rows, rate snapshots, discounts, tax calculations, and status history remain **Not Implemented** in the database.

Admin Rental Contract Management stores demo contract data in browser `localStorage` when available. Accepted quotation choices are read from the separate sample quotation data; selecting one does not create a PostgreSQL relationship. Contract records, terms, status history, signatures, and renewal reminders are **Not Implemented** in the database.

Admin Mobilization & Return records use browser `localStorage` only. The assignment form reads Admin sample bookings and equipment but does not update those records or create database foreign keys. Dispatch history, condition checklists, inspection image uploads, actual returns, damage charges, and logistics status tables are **Not Implemented** in PostgreSQL.
## Operations and timesheet data status

**Planned, not implemented:** a database could later store equipment operation shifts with links to a rental, equipment asset, operator, work site, work date, start/end times, fuel, idle time, breakdown time, notes, and a customer approval state. The current `OPS-` records are browser demo samples and are not PostgreSQL rows.
## Maintenance data status

**Planned, not implemented:** a future database could store service schedules, equipment references, maintenance type/status, service and next-service dates, meter hours, expenses, technician/provider, breakdown reports, attachments, and status history. The current maintenance records are sample objects in browser local storage, not PostgreSQL rows.
## Invoice and payment data status

**Planned, not implemented:** a future database could store invoices with customer, equipment, and booking references; rental dates; line charges; discount; tax; due date; and payment records. Each payment would reference an invoice and include amount, date, method, and transaction reference. The current sample data is stored in this browser only and is not in PostgreSQL.
## Admin notifications and reminders data

**Planned, not implemented:** a future database could store Admin notification category, title, message, creation time, read state, important flag, and user ownership. Reminder rows could hold title, description, category, due date/time, priority, status, and creator. Current demo items live in browser local storage, not PostgreSQL.
## Admin profile storage status

**Planned, not implemented:** profile details and image references could later be associated with an authenticated Admin user record in PostgreSQL, with profile images stored in a secure file service. Current editable details and image preview are in browser local storage. Passwords must not be stored as plain text; real password changes should use a secure authentication service.
