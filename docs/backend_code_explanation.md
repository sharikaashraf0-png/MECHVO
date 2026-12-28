# Backend Code Explanation

## Implementation status: Not Implemented

There is currently no backend source folder, Python package, FastAPI application, API endpoint, authentication service, or database connection in the project. This document explains a **planned** backend design so it is clear what could be built later. The examples below are teaching examples, not existing MECHVO code.

## Planned folder layout

```text
backend/                         # Not present yet
  app/
    main.py                      # Create FastAPI app and include routers
    api/routes/                  # HTTP endpoint files by feature
    schemas/                     # Request and response validation models
    models/                      # Database table mappings, if an ORM is chosen
    services/                    # Rental business rules
    repositories/                # Database read/write operations
    core/config.py               # Environment-based configuration
  tests/                         # Future backend checks
  requirements.txt               # Future Python dependencies
```

Do not create these files by copying this outline without deciding the project's design and dependencies.

## Planned responsibilities

1. **API routes** receive HTTP requests and return responses.
2. **Schemas** check the shape and type of incoming and outgoing data.
3. **Services** apply rules, such as whether a machine can be booked for a date range.
4. **Repositories/database layer** reads and writes stored records.
5. **Authentication and authorization** identify the user and decide what the user may do.
6. **AI service boundary** may request a model prediction, then report it as an estimate.

These components are all **Not Implemented**.

## Planned example request

If built, a future `POST /api/bookings` might receive equipment ID, requested dates, and delivery details. The API should validate the fields, confirm the customer is allowed to book, check availability, save the request, and return a booking ID and status. A real system also needs error handling, transaction safety, and permission checks. This endpoint does not exist now.

The current React booking request page performs basic browser validation, calculates a sample estimate, and writes a Pending Review example to browser `localStorage`. This does not implement this planned endpoint: it does not contact FastAPI, verify live availability, or save to PostgreSQL. **Backend booking workflow: Not Implemented.**

The Customer Profile screen also stores edited sample contact fields in browser `localStorage`. Its password form only demonstrates browser-side checks; it does not verify or update a real password. Profile APIs, authentication, and password management are **Not Implemented**.

The Help & Support page currently validates sample requests in the browser and may store them in browser `localStorage`. A support-ticket API, staff inbox, and PostgreSQL persistence are **Not Implemented**; no request is sent to a real support team.

## Security notes for future work

- Never place database passwords in React source code.
- Validate input on the server even if the browser also checks it.
- Protect customer and admin operations with authentication and role permissions.
- Store passwords using a secure password hashing method, never as readable text.
- Keep secrets in environment variables or a secret store, not in Git.
- Avoid returning private data the requesting user should not see.


The Admin Booking Management screen changes a separate frontend sample list and browser `localStorage` only. Booking approval/rejection endpoints, reason audit records on a server, equipment dispatch, and persistence in PostgreSQL are **Not Implemented**.

The Admin Quotation Management workflow is frontend-only. Creating, changing status, editing, and deleting quotes does not call a quotation API or email/SMS delivery service. Quote persistence, PDF generation on a server, and authorization are **Not Implemented**.

The Admin Rental Contract page creates and edits browser-only sample records. Contract signing, electronic verification, legal document delivery, expiry notifications, and backend persistence are **Not Implemented**.

The Mobilization & Return screen creates a separate browser-only logistics record from Admin sample booking/equipment choices. Dispatch status, driver/operator details, checklist photos, return inspections, and charges do not call a logistics API. GPS tracking, delivery partner integration, real notifications, and backend persistence are **Not Implemented**.
## Operations and timesheets backend status

**Not Implemented:** the operations page currently stores demo timesheets in browser local storage. No FastAPI endpoint accepts operation entries, and no server confirms an approval. A future backend would need authenticated endpoints, validation, and an audit history before these records could be treated as operational records.
## Maintenance backend status

**Not Implemented:** scheduling, breakdown reports, technician assignment, maintenance costs, documents, and risk predictions are currently frontend demonstration data. No FastAPI endpoints, file upload service, telemetry integration, or model inference API exists. The AI risk labels are predefined examples rather than model output.
## Payment and invoice backend status

**Not Implemented:** invoices and payment history currently use frontend sample records in browser local storage. No FastAPI invoice endpoint, accounting integration, payment gateway, card handling, or real transfer exists. The Record Payment action only adds a demo entry in the browser.
## Notifications backend status

**Not Implemented:** Admin notifications and reminders are local sample entries only. The app does not send email, SMS, push notifications, or real operational alerts. Reminder due states are calculated in the browser; there is no scheduled backend worker.
## Admin account and security status

**Not Implemented:** Admin identity values are sample frontend data. Login currently routes to a portal without server authentication. The Admin Profile password form performs basic demo checks only and changes no credential. Two-step verification is informational demo text; it is not active.
