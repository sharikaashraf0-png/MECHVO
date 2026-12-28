# Project Workflow

## Current frontend status: Implemented

The frontend is in `frontend`. Its `package.json` provides the commands below. Run these commands in PowerShell from the frontend folder.

```powershell
cd C:\Users\shari\OneDrive\Documents\mechvo\frontend
npm.cmd install
npm.cmd run dev
```

Open the local URL Vite prints, usually `http://localhost:5173`. `npm.cmd` works in PowerShell environments where the `npm.ps1` script is blocked by the execution policy. If dependencies are already installed, `npm.cmd install` may not be needed.

## Current app routes

- `/` or `/login`: login screen UI.
- `/register`: Customer registration form with browser-only validation and demo confirmation; it does not save an account.
- `/customer/equipment`: sample equipment catalog with working search, category, price, and availability filters.
- `/customer/equipment/:id`: details for the matching sample equipment ID, with a responsive gallery, specs, price, and Back to Equipment link. Book Now opens the booking placeholder; no rental is saved.
- `/customer/book-equipment`: responsive booking request form based on the desktop and mobile Stitch exports. Equipment Details passes the selected machine using `?equipmentId=...`; the Customer navigation also opens this route.
- `/customer/dashboard`: responsive Customer dashboard with sample booking totals, equipment recommendations, recent activity, notifications, payment reminders, and rental activity chart.
- `/customer/my-bookings`: responsive sample booking list with All, Pending, Approved, Rejected, and Completed tabs, search, category filter, and booking summaries.
- `/customer/my-bookings/:id`: details for a selected sample booking, including equipment, date range, site, specifications, and price breakdown.
- `/customer/profile`: customer contact/company/address profile; Edit Profile and Save Changes update sample data in this browser. Password form is demo-only and does not change account credentials.
- `/customer/notifications`: sample booking, payment, delivery, return, and rental updates. Filter by All, Bookings, Payments, or Reminders; mark one or all read. Read status and unread count update in this browser only.
- `/customer/ai-pricing`: sample Rental Price Estimator. Choose equipment/dates, enter a delivery charge, and see the formula-based estimate. Continue passes equipment and dates to `/customer/book-equipment`.
- `/customer/ai-assistant`: responsive Support Chat with FAQ prompts and rule-based sample answers. Chat history lasts only while the page is open; no AI API or real support is connected.
- `/customer/payments`: sample Payment & Invoice history with totals, Paid/Pending/Overdue filters, search, invoice preview, and browser Print / Save as PDF. It does not process payments.
- `/customer/documents`: sample document library with type filters and search. View opens a printable sample; Download saves a sample text record. Neither action issues a real document.
- `/customer/help-support`: FAQs, rental guidance, and a sample support form/history. Submissions are not sent to a real support team.
- `/admin` or `/admin/dashboard`: Admin portal shell and sample dashboard. Revenue, fleet, booking, activity, and alert values are illustrative only.
- Other paths in `customerRoutes.js` or `adminRoutes.js`: corresponding module placeholder.

Use the sidebar links to move between pages and placeholders. Select View Details on an equipment card to open its ID-based details route; use Back to Available Equipment to return. Book Now opens the request form with that equipment preselected. Enter contact details, dates, rental location, and delivery address. The page calculates the date difference and a sample estimate (daily price multiplied by rental days, plus a flat $150 delivery estimate). Submit to see a sample booking ID. The request is marked Pending Review and stored in this browser's local storage, so it appears in My Bookings on this browser; it is not sent to a server or saved in a database. On My Bookings, choose a status tab, search by booking/equipment/site, or select a category. Select View Details to open a sample booking. Submitting the login form sends the selected Customer role to the dashboard and Admin role to the Admin dashboard. This is only demo navigation; it does not authenticate users.

On the Admin Dashboard, review the sample fleet summary, switch the revenue chart period, and use the dashboard links to open existing Admin sections. Those sections are placeholders, and the displayed sample values/actions do not change stored equipment or booking records.

On Profile, select **Edit Profile**, change the sample contact/address fields, and select **Save Changes**. Those edits are stored in browser local storage only. The Change Password form is for demonstration and validation; it cannot change the password because there is no authentication service.

On Notifications, use the category tabs to filter the feed. **Mark as Read** changes one item's state; **Mark All as Read** clears the unread count. The state is saved in browser local storage and is not generated by live booking/payment services.

On Price Estimator, choose a machine, start/end dates, and delivery charge. The page calculates `daily price x rental days + delivery charge`; it does not use an AI model or live price data. **Continue to Booking Request** opens the existing form with the selected machine and dates filled in.

On Support Chat, enter a question or select an FAQ prompt. Sample answers cover equipment, prices, booking steps/status, payments, returns, and support contact. Use **Clear conversation** to reset the current page's chat. The responses are keyword-based examples, not answers from a real AI model.

On Payments, filter or search the sample invoice list. **View Invoice** opens an invoice preview. **Print / Save as PDF** opens the browser print dialog; choose a printer or the browser's PDF option. The amount and status are examples, and no money is collected or transferred.

On Documents, choose a document type or search by its name, number, booking ID, or machine. **View Document** opens a sample sheet; **Download** saves a plain-text sample. The rental agreement is explicitly a non-legal placeholder, not a contract to sign.

On Help & Support, choose an FAQ topic, open a question for its answer, and fill in the subject, category, and message fields to create a demo request. The page confirms the sample request and displays it in the local history. It is not sent to staff or saved to a server/database.

## Existing project commands

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

- `lint` checks source style and common code issues with ESLint.
- `build` makes production assets in `frontend/dist`.
- `preview` serves the already-built output locally; run `build` first.

These scripts are **Implemented**. They do not test future backend/AI features.

## Future backend workflow — Not Implemented

No `backend` folder or Python configuration currently exists, so the following is a high-level future workflow, not a command sequence that can run today:

1. Choose and document Python/FastAPI dependencies.
2. Create a backend application and API routes.
3. Configure PostgreSQL safely using environment variables.
4. Create database migrations and development data.
5. Start the API using the chosen server command, often Uvicorn for FastAPI.
6. Configure the frontend API base URL and connect actual screens.
7. Add authentication, validation, tests, and error handling before release.

An example command like `uvicorn app.main:app --reload` will only work after the backend files and dependencies have been created. It does not work in the current project.

## Current verification record

At the time this guide was written, `npm.cmd run lint` and `npm.cmd run build` completed successfully. A local preview also returned HTTP 200 for `/`, `/login`, `/customer/dashboard`, `/admin/dashboard`, and `/admin/maintenance`. This verifies the current frontend shell and fallback hosting, not complete business features.


## Admin Equipment Management demo

Open **Equipment** in the Admin sidebar or choose **Add Equipment** on the Admin Dashboard. Search by asset name or ID and filter by category/status. Add or edit equipment to update the browser's sample list; delete asks for confirmation. Choose an image file to preview it before saving. Changes are sample data for this browser only. The AI Equipment Image Recognition area returns a fixed example prediction and does not analyze the image.

## Admin Customer Management demo

Open **Customers** in the Admin sidebar. Search the sample directory and use the status tabs to filter accounts. Choose **Add New Customer** or **Edit** to change browser-only sample data. **View details** opens a panel with example rental history and balance information. Use Activate/Deactivate to change a sample account; deactivation asks for confirmation. The displayed booking/payment details are not real, and changes are not sent to a server.

## Admin Booking Management demo

Open **Bookings** in the Admin sidebar. Search the sample booking ID, customer, or machine and select a status tab. Open **Details** to review dates, duration, estimated rent, and sample history. Pending requests can be approved or rejected with a written reason. For an approved request, choose a sample machine to assign; then you can move it to Active and Completed. The Admin sample list is not linked to Customer submissions and changes are only browser demo data.

## Admin Quotation Management demo

Open **Quotations** in the Admin sidebar and choose **Create Quotation**. Select a sample customer and machine, choose dates and a daily, weekly, or monthly rate period, then enter additional charges, discount, and tax. The page recalculates duration and totals. Save the quote to this browser's sample list, then use View, Edit, Delete, or Print. The printable quotation is a demonstration, not a binding offer or invoice. Browser storage may be cleared and no quote is sent to a customer.

## Admin Rental Contract Management demo

Open **Contracts** in the Admin sidebar. Use the status tabs or search to find a sample contract. Choose **Create Contract** to generate a unique sample contract ID. If an accepted sample quotation exists, choose it to prefill its customer, equipment, dates, and amount; otherwise choose from the sample lists. Fill in dates, charges, status, terms, and additional conditions. View or print a sample agreement, edit it, or delete it with confirmation. Active sample contracts expiring within 30 days appear in renewal reminders. Printed agreements are not legally binding and are not signed or verified.

## Admin Mobilization & Return demo

Open **Mobilization & Return** from the Admin sidebar. Search by booking, equipment, or customer and select a status filter. Use **Assign Approved Booking** to choose an approved Admin sample booking, an available sample machine, driver/operator, dates, and transport charges. Open a record to complete the pre-dispatch checklist, preview inspection images, and manually advance dispatch/delivery/rental states. For Return Pending records, enter the actual return date, complete the return checklist, record damage or missing parts and charges, save the inspection, then close the return. These changes are browser demo records only; no live tracking or real delivery update is provided.
## Admin rental operations demo

Open `/admin/operations` in the running Vite app. The Admin sidebar link opens the operations and timesheets page. Use **Add daily entry** to enter a sample shift; working hours update from the start and end times. Search, operation status, and Daily/Weekly/Monthly controls filter the sample history. Entries may be kept in this browser's local storage. They are not sent to a backend, do not represent live machine tracking, and do not record actual customer approval.
## Admin maintenance demo

Open `/admin/maintenance` from the Admin sidebar. Schedule a sample service or report a breakdown, choose an equipment asset, and enter service details. Use the search field and status tabs to find records, select a new status to update a demo record, or open View to read its history. Image and PDF attachments are previewed within the browser demo. The AI Predictive Maintenance box shows fixed examples only; no real AI model runs.
## Admin payments demo

Open `/admin/payments` in the Admin portal. Create an invoice using sample customer/equipment records, select rental dates, and enter charges; the total and due date display in the invoice. Use filters and search to find records. Open View to inspect or print the MECHVO sample invoice, or add a full/partial sample payment with a method and see the balance update. Edit or delete with the available actions. No real payment is processed; records remain browser demo data.
## Admin reports demo

Open `/admin/reports`. Choose a date-range button to view a different sample summary, switch the demand chart between demand and revenue, search the report table, or filter its categories. Export Report and Download CSV create browser files from sample rows; Print Report uses the browser print dialog. Forecasts and totals are demonstrations and do not come from an ML model or live ledger.
## Admin Notifications & Reminders demo

Open `/admin/notifications` from the Admin sidebar. Search and filter sample alerts, open details, toggle read or important state, or mark all as read. The Admin sidebar unread badge updates as read states change. In Reminder Management, create/edit sample reminders, mark one complete, filter upcoming/completed/overdue items, or delete after confirmation. All changes stay in this browser when local storage is available; no message is sent.
## Admin profile demo

Open `/admin/profile` from the Admin sidebar. Select Edit Profile to change contact details and optionally preview a small profile image; Save Changes stores the sample data in this browser, while Cancel discards edits. The password form only checks length and confirmation, then clears the fields without saving or changing a password. Log Out asks for confirmation and returns to `/login`; it does not end a server session because authentication is not connected.
## Admin AI Assistant demo

Open `/admin/chatbot` from the Admin sidebar. Choose a suggested question or type a question about sample bookings, maintenance, payments, equipment popularity, or monthly booking activity. The assistant briefly shows a typing state, reads the relevant frontend sample records, and returns a rule-based answer with links to related Admin pages. Clear Chat asks for confirmation and clears the tab-session conversation. The assistant does not use a real AI model.
