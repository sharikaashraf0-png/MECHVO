# Project Architecture

## Current status

**Frontend scaffold: Partially Implemented. Backend, database, and AI architecture: Not Implemented.** The boxes marked “planned” describe a reasonable future design, not code that is running now.

## Current files and responsibilities

```mermaid
flowchart TD
  HTML[frontend/index.html] --> ENTRY[frontend/src/main.jsx]
  ENTRY --> APP[frontend/src/App.jsx]
  APP --> LOGIN[pages/Login.jsx at / and /login]
  APP --> DASH[features/customer/CustomerDashboard.jsx at /customer/dashboard]
  APP --> BOOKINGS[features/customer/MyBookings.jsx and BookingDetails.jsx]
  BOOKINGS --> BOOKINGDATA[bookingsData.js sample records]
  APP --> REQUEST[features/customer/BookingRequest.jsx]
  REQUEST --> BOOKINGDATA
  APP --> PROFILE[features/customer/CustomerProfile.jsx]
  PROFILE -. browser local storage .-> PROFILEDATA[Sample profile values]
  APP --> NOTIFICATIONS[features/customer/CustomerNotifications.jsx]
  NOTIFICATIONS --> NOTIFICATIONDATA[notificationsData.js sample messages]
  NOTIFICATIONDATA -. read state only .-> STORAGE[(Browser local storage)]
  APP --> ESTIMATOR[features/customer/CustomerPriceEstimator.jsx]
  ESTIMATOR --> EQUIPMENTDATA[equipmentData.js sample equipment]
  ESTIMATOR -->|equipment ID and dates in URL| REQUEST
  APP --> CHAT[features/customer/CustomerSupportChatbot.jsx]
  CHAT --> EQUIPMENTDATA
  CHAT --> BOOKINGDATA
  APP --> PAYMENTS[features/customer/CustomerPayments.jsx]
  PAYMENTS --> PAYMENTDATA[paymentsData.js fixed sample invoices]
  APP --> DOCUMENTS[features/customer/CustomerDocuments.jsx]
  DOCUMENTS --> DOCUMENTDATA[documentsData.js sample records]
  DOCUMENTDATA --> BOOKINGDATA
  APP --> SUPPORT[features/customer/CustomerHelpSupport.jsx]
  SUPPORT --> SUPPORTDATA[supportData.js FAQs and sample requests]
  SUPPORTDATA -. optional browser-only sample history .-> STORAGE
  APP --> ROUTES[Admin and Customer route lists]
  ROUTES --> LAYOUT[layouts/PortalLayout.jsx]
  LAYOUT --> PAGE[Customer feature pages or ModulePage placeholder]
  APP --> ADMIN[features/admin/AdminDashboard.jsx]
  ADMIN --> ADMINDATA[adminDashboardData.js sample metrics and activity]
  ADMIN --> LAYOUT
  LAYOUT --> CSS[layouts/PortalLayout.css]
```

`main.jsx` mounts React into the HTML element whose id is `root`. `App.jsx` checks `window.location.pathname`, chooses login, registration, a specific Customer feature page, or a route-list entry. Customer pages and placeholders use the shared portal layout.

## Current route flow

The app uses a small path lookup in `App.jsx`; no routing package is installed. Examples:

| URL path | Current screen |
|---|---|
| `/` or `/login` | Existing login design |
| `/customer/dashboard` | Customer portal layout and sample-data dashboard |
| `/customer/equipment` | Customer equipment catalog with filters |
| `/customer/equipment/:id` | Selected equipment details from the sample catalog |
| `/customer/book-equipment?equipmentId=:id` | Sample rental request form with selected equipment and browser-side estimate |
| `/customer/my-bookings` | Sample bookings, including browser-local request samples |
| `/customer/profile` | Customer profile form with browser-local sample edits |
| `/customer/notifications` | Filterable sample messages and browser-local read state |
| `/customer/ai-pricing` | Formula-based sample rental estimate, not an AI prediction |
| `/customer/ai-assistant` | Rule-based sample support chat with current-page session history |
| `/customer/payments` | Filterable sample invoices with print preview; no gateway integration |
| `/customer/documents` | Searchable sample document library with preview and text download |
| `/customer/help-support` | FAQs, rental guidance, validated sample request form, and sample history |
| `/admin` or `/admin/dashboard` | Admin portal layout and responsive sample dashboard |
| Any unlisted path | “Page not found” screen |

Links use ordinary `<a href>` navigation. The login form directs the selected Customer role to `/customer/dashboard` and Admin role to `/admin/dashboard`; this is a frontend demo transition, not authentication. There is no login session, role permission check, or protected route. Dashboard, booking, profile, notification, chat, payment, documents, and equipment data are local samples. Profile edits, notification read states, and new booking examples use browser `localStorage`; this is not PostgreSQL or server persistence. Payment and document examples are fixed frontend records. Chat history remains in React page state. Support Chat uses keyword rules rather than AI, payments are not processed, rental documents are not legal/official, and the password form does not update credentials.

The Admin Dashboard also uses fixed frontend sample values. Its charts are visual summaries, not reports generated from live rental or payment records. Other Admin routes still show placeholders.

Help & Support is frontend-only: FAQs and contact details are sample content. Submitted demo requests appear in page state and may be kept in browser `localStorage`; nothing is sent to a real support team or saved in PostgreSQL.

## Planned full system architecture

```mermaid
flowchart LR
  C[Customer/Admin browser] --> FE[React frontend]
  FE -. HTTPS JSON requests .-> API[FastAPI backend]
  API -. read and write .-> DB[(PostgreSQL database)]
  API -. feature data .-> ML[ML prediction services]
  API -. optional image .-> CV[Image recognition model]
```

The future backend should validate input, enforce user permissions, and apply rental rules. PostgreSQL would store the lasting business records. AI/ML services would return suggestions to the backend; the backend would decide what information is safe and useful to return to the frontend. These components are **Not Implemented**.

## Suggested request example (planned)

1. A customer opens equipment search in React.
2. React sends a future `GET /api/equipment` request.
3. FastAPI checks the request and reads available equipment from PostgreSQL.
4. FastAPI returns JSON; React displays the results.

No step in this example currently happens. There is no API call in the current route scaffold.

## Trust boundaries and future responsibilities

- The browser is controlled by the user. It must not be trusted to enforce permissions by itself.
- The backend should validate important inputs and check a user's permissions on every protected operation.
- Database credentials belong in backend environment configuration, not in browser code.
- Model results should be treated as estimates. They should not silently replace business decisions.


## Admin Equipment Management update

`/admin/equipment` is rendered by `features/admin/AdminEquipment.jsx` inside the shared `PortalLayout`. It reads starter sample records from the existing Customer equipment dataset through `adminEquipmentData.js`, then keeps Admin edits in React state and browser `localStorage` when available. Image recognition is only a UI demo; there is no image-analysis service or CNN model in the architecture yet.

## Admin Customer Management update

The `/admin/customers` route renders `features/admin/AdminCustomers.jsx` within the existing shared Admin `PortalLayout`. `adminCustomersData.js` supplies sample records and optional browser-local storage. The detail panel shows example rental and payment fields; the page does not call an API or database.

## Admin Booking Management update

`/admin/bookings` renders `features/admin/AdminBookings.jsx`. The feature reads its own sample records from `adminBookingsData.js`; status, rejection reason, assignment, and history updates are kept in frontend state and optionally browser `localStorage`. This is intentionally separate from the Customer booking dataset. There is no approval API, dispatch service, or database persistence.

## Admin Quotation Management update

`/admin/quotations` renders `features/admin/AdminQuotations.jsx`. It reads separate quote state plus the existing browser-local Admin customer and equipment demo lists. Calculations and printable document markup run in the browser; quotation state may be saved to browser `localStorage`. No quote API, PDF service, or database persistence exists.

## Admin Rental Contract Management update

`/admin/contracts` renders `features/admin/AdminContracts.jsx`. It reads contract records from `adminContractsData.js`, sample customers/equipment from the Admin browser demo stores, and accepted sample quotations from `adminQuotationsData.js`. Contract changes may be stored in browser `localStorage`; the printable agreement is generated in the browser. No legal signature service, backend, or database is connected.

## Admin Equipment Mobilization & Return update

`/admin/mobilization` renders `features/admin/AdminMobilization.jsx`. It reads approved bookings from the Admin sample booking helper and available assets from the Admin sample equipment helper to create a separate logistics record. Other sample logistics records and changes are held in React state and optional browser `localStorage`. Photo previews run in the browser. There is no GPS/dispatch service, API, or database link.
### Admin operations and timesheets (implemented as a frontend demo)

`AdminOperations.jsx` reads sample operation entries from `adminOperationsData.js`, calculates shift duration in the browser, and writes submitted sample entries to local storage. The flow is: Admin enters a shift → React calculates working hours → React updates the visible list → browser storage may retain the sample. There is no operations API, GPS connection, or customer approval service yet.
### Maintenance module (frontend demo)

`AdminMaintenance.jsx` gets Admin equipment options through `adminMaintenanceData.js`, keeps form and filter state in React, and saves sample service records to browser local storage. Attachments are preview data, not uploaded to a server. The predictive-maintenance panel reads fixed JavaScript examples; a future Python/Scikit-learn service is only a possible architecture, not an existing connection.
### Admin payments module (frontend demonstration)

`AdminPayments.jsx` reads Admin sample customers/equipment and sample invoice records from `adminPaymentsData.js`. React calculates the invoice totals and payment status. Sample payment entries are stored inside the invoice record in browser local storage; the print view is generated by the browser. There is no payment processor, API, or server database in this flow.
### Reports and analytics module

The Reports page renders locally stored-in-code sample series from `adminReportsData.js`. React state selects a reporting period, report category, search text, and sample forecast view. Charts are drawn with HTML/CSS; CSV files are generated in the browser and printing uses the browser dialog. There is no reporting API, database aggregation, or ML inference service in this module.
### Admin notifications and reminders

`AdminNotifications.jsx` reads and changes notification/reminder samples via `adminNotificationsData.js`. Notifications and reminders use separate browser storage keys. Notification changes dispatch an Admin-specific browser event; `PortalLayout.jsx` responds and updates only the Admin unread badge. Customer notification storage and badge events remain independent. There is no notification server or delivery integration.
### Admin profile module

`AdminProfile.jsx` uses React state for the profile form and browser local storage for demo profile details and an optional small image preview. Password inputs remain in component memory and are cleared after validation; they are not part of stored profile state. The logout button returns to the current `/login` route and does not manage a server session.
### Admin chatbot

The React component `AdminChatbot.jsx` routes messages through local keyword rules and reads frontend sample-data helpers. It saves conversation messages in browser `sessionStorage` for the current tab. Relevant responses contain links to existing Admin routes. There is no API, LLM, or backend connection. `/admin/ai-assistant` remains a compatible path alias for `/admin/chatbot`.
