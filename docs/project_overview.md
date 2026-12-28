# MECHVO Project Overview

## Current implementation status

**Project scaffold: Partially Implemented.** The current app is a React/Vite frontend with login and customer registration screens, sample Customer Dashboard, equipment catalog/details, a booking request form, and Customer/Admin navigation. Other modules remain placeholders. It does not process approved rentals, authenticate users, call a server, or run AI models. Booking requests are sample records stored in this browser's local storage.

| Area | Status | What is true today |
|---|---|---|
| React application shell | Implemented | Vite loads React from `frontend/src/main.jsx`. |
| Login screen design | Implemented | The form and role selector render. Form submission does not authenticate. |
| Customer/Admin navigation scaffold | Partially Implemented | Route lists and shared navigation exist. Customer screens and the sample Admin dashboard render; remaining Admin destinations are placeholders. |
| Stitch design references | Partially Implemented | Recommended export folder names are attached to placeholder route data. |
| API, backend and database | Not Implemented | No backend or database code/configuration is present. |
| AI/ML models | Not Implemented | The Stitch exports show concepts, not working trained models. |

## Introduction

MECHVO is the planned Smart Construction Equipment Rental Management System. It is intended to help customers find and rent construction equipment and help a rental business manage its fleet, bookings, maintenance, payments, and reports. “Smart” describes the planned use of data and AI/ML; it does not mean those models are already running.

## Problem statement

Equipment rental work can involve many separate tasks: checking availability, collecting booking information, maintaining equipment records, arranging service, and tracking payments. When these tasks are handled manually or in separate tools, staff may have difficulty seeing the same up-to-date information. MECHVO proposes one system to organize these tasks. This is the project motivation, not a claim that the current scaffold has already solved the problem.

## Objectives

1. Give customers a clear way to browse equipment and request a rental.
2. Give staff a central place to manage equipment, customers, bookings, contracts, and payments.
3. Help staff track service schedules, repairs, and equipment condition.
4. Present useful operational reports.
5. Explore AI/ML assistance for price estimates, maintenance, image recognition, and rental-demand planning.
6. Keep customer and administrator experiences organized by role.

## Planned modules and status

| Module | Status | Purpose |
|---|---|---|
| Login and customer registration | Partially Implemented | Login UI and a validated registration demo exist. No account is saved and login does not authenticate. |
| Customer dashboard | Partially Implemented | Responsive dashboard uses sample profile, booking, reminder, activity, and equipment data; nothing is saved or fetched. |
| Available equipment browsing | Partially Implemented | Responsive sample catalog with search, category, price, and availability filters. Data is local sample data; no server is connected. |
| Equipment details | Partially Implemented | Responsive parameterized page reads the selected machine from sample data and passes its ID to the booking request form. |
| Customer booking request | Partially Implemented | Responsive Stitch-based form validates required fields and dates, calculates an estimate, displays a sample confirmation, and stores sample requests in browser local storage. No server/database save or staff approval exists. |
| Customer My Bookings | Partially Implemented | Responsive list and details screens show built-in and browser-stored sample bookings with status tabs, search, and category filter. No booking is fetched from a server. |
| Customer Profile | Partially Implemented | Responsive profile/contact/address form uses browser-only sample data. Profile edits can be stored in this browser. Password change is demo validation only; there is no authentication. |
| Customer Notifications & Reminders | Partially Implemented | Responsive sample feed supports All, Bookings, Payments, and Reminders filters, read/unread actions, unread count, and browser-local read state. Automatic alerts are not connected to a backend. |
| Customer Rental Price Estimator | Partially Implemented | Calculates sample daily rate times rental days plus a customer-entered delivery charge. This is a fixed frontend calculation, not an AI/ML prediction. Continue passes equipment and dates to the booking request form. |
| Customer Support Chat | Partially Implemented | Responsive rule-based sample chatbot answers common rental questions using equipment and booking samples. No real AI model, API, or live support is connected. |
| Customer Payments & Invoices | Partially Implemented | Responsive payment history and invoice preview use sample booking amounts. Status filters, search, summary totals, and browser print/save-as-PDF work. No payment gateway, real transaction, or database is connected. |
| Customer Rental Documents | Partially Implemented | Responsive sample document library covers agreements, confirmations, quotations, invoices, delivery, and returns. Search, type filters, safe text downloads, and printable sample previews work. No real legal or operational documents are issued. |
| Customer Help & Support | Partially Implemented | Responsive FAQs, rental guidance, sample contact details, and a validated support request form work with frontend-only sample history. Requests are not sent to a real team; browser storage is optional. |
| Admin dashboard | Partially Implemented | Responsive Stitch-referenced dashboard displays sample fleet metrics, revenue/activity charts, booking rows, activities, maintenance alerts, notifications, and quick links. Values are demo data; management actions are not implemented. |
| Admin customer/equipment management | Partially Implemented | Navigation placeholders exist; management tools do not. |
| Admin contract/quotation management and reports | Not Implemented | Admin references exist; no management workflow or reporting is implemented. Customer document examples do not create real contracts or quotes. |
| Maintenance and equipment operations | Not Implemented | No service records, alerts, or operational logic. |
| AI/ML models | Not Implemented | No model or inference API exists. The price estimator uses arithmetic and Support Chat uses simple keyword rules. |

## Intended user roles

- **Customer:** finds equipment, sends rental requests, and views their own rental information.
- **Administrator/staff:** maintains equipment and customer records and oversees rental operations.

The current login role selector changes the displayed text. It does not check a password or protect routes. The current route lists are navigation scaffolding, not access control.

## Planned workflow

```mermaid
flowchart LR
  A[Customer opens portal] --> B[Browse equipment]
  B --> C[View equipment details]
  C --> D[Submit rental request]
  D --> E[Staff reviews request]
  E --> F[Confirm booking and contract]
  F --> G[Equipment is rented]
  G --> H[Return, payment, and service records]
  H --> I[Reports and optional AI insights]
```

This is the proposed product workflow. The React app currently has the login and registration user interfaces plus placeholder navigation; the rental workflow is not implemented.

## Stitch design references

The original exports are kept separately at `C:\Users\shari\OneDrive\Documents\stitch_mechvo_equipment_rental_login`. The current frontend routes refer to selected export folder names, such as `mechvo_admin_dashboard_2` and `mechvo_customer_dashboard_2`. The reference strings do not copy or import the original files into React.


## Admin Equipment Management update

**Admin Equipment Management: Partially Implemented.** The responsive page uses the Stitch desktop export `mechvo_equipment_management` and mobile export `mechvo_admin_equipment_management_mobile`. It lists sample machines with search and category/status filters. Add, edit, image preview, and delete with confirmation work in the browser and use local storage when available. These changes are not sent to a backend or saved in a database. The image-recognition section is a demo with fixed sample output; no CNN, TensorFlow/Keras model, or API is connected.

## Admin Customer Management update

**Admin Customer Management: Partially Implemented.** A responsive sample customer directory now includes profile initials, IDs, contact/company details, registration dates, status tabs, search, add/edit forms, account activation, a customer details panel, and example booking/payment history. Records may be kept in this browser's local storage. The sample balances and histories are not live financial or rental records; no backend or database is connected. The reference designs are `mechvo_admin_customer_management` and `mechvo_admin_customer_management_mobile`.

## Admin Booking Management update

**Admin Booking Management: Partially Implemented.** The responsive page follows the Stitch desktop `mechvo_booking_management` and mobile `mechvo_admin_booking_management_mobile` references. It shows separate Admin sample requests, status filters, details/history, date-based rental duration and amount estimates, approve/reject actions, and sample machine assignment. Status changes are stored in this browser when possible. These records are not connected to Customer Portal bookings, staff operations, a backend, or a database.

## Admin Quotation Management update

**Admin Quotation Management: Partially Implemented.** A responsive quotation list and create/edit/view/delete workflow uses the Stitch desktop `mechvo_admin_quotation_management` and mobile `mechvo_admin_quotation_management_mobile` designs. Customer choices come from the Admin sample customer records and equipment choices from the Admin sample equipment list. Rental dates, rate period, daily/weekly/monthly rates, add-on charges, discount, tax, and totals are calculated in the browser. Quotes can be printed as sample MECHVO quotation documents. No backend, database, real quote delivery, or binding offer is connected.

## Admin Rental Contract Management update

**Admin Rental Contract Management: Partially Implemented.** The responsive page follows `mechvo_admin_contract_management` and its mobile companion. It lists, searches, filters, creates, edits, and deletes sample contract records. A new contract can use an accepted sample quotation when one exists. The page calculates rental duration and estimated amount, tracks expiry dates, and shows reminders for active sample contracts ending within 30 days. A MECHVO-branded print view is clearly marked as a sample, unsigned, and not legally binding. Contracts are browser-only examples; there is no legal signing, electronic verification, backend, or database connection.

## Admin Equipment Mobilization & Return update

**Admin Equipment Mobilization & Return: Partially Implemented.** A responsive page follows the closest available Stitch references, `mechvo_equipment_operations` and `mechvo_admin_equipment_operations_mobile`. It lists sample mobilization records, filters/searches them, and lets an Admin create a mobilization record from an approved Admin sample booking and an available Admin sample equipment item. Checklists, photo previews, status steps, return date, damage/missing-parts notes, charges, and event history are browser-only demo behavior. No real GPS, delivery tracking, dispatch service, backend, or database is connected.
## Admin rental operations and timesheets

The Admin portal includes `/admin/operations` for recording sample daily machine activity. It shows equipment, booking, customer, site, operator, working time, idle time, breakdown downtime, fuel use, operation status, and a sample customer timesheet approval state. Working hours are calculated from the entered start and end times. Daily, weekly, and monthly filters use the work date. **Partially Implemented:** this is a frontend demonstration that uses browser local storage. It does not receive live equipment tracking or actual customer approval.
## Admin maintenance management

The Admin portal contains a sample Maintenance Management page at `/admin/maintenance`. Administrators can review sample service records, search and filter them, schedule a service record, report a breakdown, attach image/PDF previews, and update a sample status. The page also shows clearly marked example predictive-maintenance risks. **Partially Implemented:** records use browser local storage; there is no backend service order or working AI prediction.
## Admin payments and invoices

The Admin Payments & Invoices page at `/admin/payments` creates sample invoices, calculates rental charges, tax, discount, and outstanding balances, and records demo payments. It supports search, status filters, payment history, editing, confirmed deletion, and printable invoices. **Partially Implemented:** records are browser demo data; there is no payment gateway, bank transfer, or backend ledger.
## Admin Reports & Analytics

The Admin Reports page at `/admin/reports` presents sample rental revenue, bookings, utilization, equipment performance, customer activity, invoice balances, and maintenance expenses. It includes monthly charts, report search/category filters, CSV export, and printing. Rental demand and future revenue/profit sections are explicitly illustrative forecasts, not outputs from an AI/ML model. **Partially Implemented:** analytics use fixed demo data and are not connected to a live database.
## Admin Notifications & Reminders

The Admin `/admin/notifications` page shows sample alerts and locally managed reminders. It supports category/search/read filters, marking individual or all notifications read, important flags, details, and confirmed deletion. Reminder entries can be created, edited, completed, filtered, and deleted. The shared Admin sidebar displays the sample unread count. **Partially Implemented:** nothing is sent by email, SMS, push, or backend service.
## Admin Profile

The Admin profile page at `/admin/profile` displays sample administrator information, allows editable contact/profile fields and a profile image preview, and has a demo password form. Profile edits are stored in this browser only. Password validation is a demonstration; no password is stored or changed and no authentication service is connected. Log Out returns to the existing login route after confirmation.
## Admin AI Assistant

The Admin portal has a demo chatbot at `/admin/chatbot`. Its predefined question rules can summarize existing Admin sample bookings, equipment, maintenance entries, invoice balances, and example equipment performance. It includes suggested questions, session-only chat history, a typing indicator, and a confirmed Clear Chat action. **Partially Implemented:** this is rule-based frontend behavior, not a real AI model or connected service.
