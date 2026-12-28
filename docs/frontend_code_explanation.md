# Frontend Code Explanation

## Current status

**Customer Portal pages and Admin Dashboard: Implemented with frontend sample data/calculations. Remaining Admin destinations: Partially Implemented (navigation and placeholders).** Booking, profile, notification read states, support request samples, and some other demo state may be stored in browser local storage; no data is sent to a backend or database. Payment and document records are fixed examples; no payment is processed and no legal document is issued. Help requests are not sent to a real support team. The estimator is not an AI model and Support Chat uses simple keyword rules. Password changes and login authentication are not implemented. This guide describes the current `frontend` folder, not a future rewrite.

## Folder map

```text
frontend/
  index.html                 Browser entry page
  package.json               Commands and installed packages
  vite.config.js             Vite configuration
  src/
    main.jsx                 Starts React
    App.jsx                  Selects the screen from the URL
    index.css                Small global CSS reset
    App.css                  Older starter styles; current App does not import it
    pages/Login.jsx           Login screen and local UI state
    pages/Login.css          Login screen styling
    pages/Registration.jsx   Customer registration form and demo behavior
    pages/Registration.css   Registration screen styling
    layouts/PortalLayout.jsx Shared Customer/Admin navigation shell
    layouts/PortalLayout.css Layout and responsive styling
    components/ModulePage.jsx Reusable placeholder page
    features/admin/adminRoutes.js      Admin route/reference data
    features/admin/AdminDashboard.jsx  Admin overview and sample charts/lists
    features/admin/AdminDashboard.css  Responsive Admin Dashboard styles
    features/admin/adminDashboardData.js Sample fleet, revenue, activity and alert records
    features/customer/customerRoutes.js Customer route/reference data
    features/customer/AvailableEquipment.jsx Equipment catalog and filters
    features/customer/AvailableEquipment.css Catalog styling and responsive layout
    features/customer/EquipmentDetails.jsx Machine details and photo gallery
    features/customer/EquipmentDetails.css Details page styling and mobile booking bar
    features/customer/equipmentData.js Sample equipment records and Stitch image URLs
    features/customer/CustomerDashboard.jsx Customer dashboard UI
    features/customer/CustomerDashboard.css Dashboard responsive styling
    features/customer/dashboardData.js Sample customer, booking, payment, reminder, and activity data
    features/customer/MyBookings.jsx Customer bookings list and status/search/category filters
    features/customer/BookingDetails.jsx Details for one sample booking
    features/customer/MyBookings.css Bookings list and details responsive styling
    features/customer/bookingsData.js Sample bookings and date/status helper functions
    features/customer/BookingRequest.jsx Rental request form, estimate, and demo confirmation
    features/customer/BookingRequest.css Responsive Stitch-based booking request styling
    features/customer/CustomerProfile.jsx Customer sample profile editing and password demo form
    features/customer/CustomerProfile.css Responsive Stitch-based profile styling
    features/customer/CustomerNotifications.jsx Customer notification feed and controls
    features/customer/CustomerNotifications.css Responsive notification feed styling
    features/customer/notificationsData.js Sample messages and browser-local read state
    features/customer/CustomerPriceEstimator.jsx Sample rental cost calculator
    features/customer/CustomerPriceEstimator.css Responsive Stitch-based estimator styling
    features/customer/CustomerSupportChatbot.jsx Rule-based Customer support chat
    features/customer/CustomerSupportChatbot.css Responsive chat styling
    features/customer/CustomerPayments.jsx Payment summary, filters, invoice preview, print action
    features/customer/CustomerPayments.css Responsive payment and print styles
    features/customer/paymentsData.js Fixed sample invoice/payment records
    features/customer/CustomerDocuments.jsx Sample document library and preview/download actions
    features/customer/CustomerDocuments.css Responsive document library and print styling
    features/customer/documentsData.js Sample document metadata tied to sample bookings
    features/customer/CustomerHelpSupport.jsx FAQ, guidance, and sample support request form/history
    features/customer/CustomerHelpSupport.css Responsive Help & Support page styling
    features/customer/supportData.js FAQ content and browser-only sample request storage
    assets/                   Existing starter images
```

## `frontend/index.html`

This is the HTML document Vite serves. `<meta charset="UTF-8">` sets text encoding. The viewport tag helps the page fit phone screens. `<div id="root"></div>` is the empty mount point React fills. The module script loads `/src/main.jsx`. The title currently says `frontend`, and the favicon points to `/favicon.svg`; these are starter settings. **Implemented.**

## `frontend/src/main.jsx`

Important lines:

```jsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
```

The imports load React's development helper, the DOM mounting function, global styles, and the top-level app.

```jsx
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

`getElementById('root')` finds the mount point in `index.html`. `createRoot` creates a React root there. `render` displays `App`. `StrictMode` can help reveal some development-time problems; it does not create a production screen by itself. **Implemented.**

## `frontend/src/App.jsx`

- The imports bring in login and registration, the shared placeholder/layout, and both role route arrays.
- `routeGroups` labels each array with its role. This lets the same rendering code serve both areas.
- `window.location.pathname` reads the path, for example `/admin/dashboard`.
- `.replace(/\/$/, '')` removes a slash at the end. `|| '/'` makes an empty path mean the home path.
- The first `if` shows Login for `/` and `/login`.
- A separate `if` shows the registration screen for `/register`.
- `/admin/dashboard` renders `AdminDashboard` inside `PortalLayout`; `/admin` opens the same page. Login already sends the Admin selection to `/admin/dashboard`.
- The matching Customer dashboard route renders `CustomerDashboard` inside `PortalLayout`.
- When the matched path is `/customer/equipment`, `App.jsx` renders `AvailableEquipment` inside the existing Customer `PortalLayout`.
- A path matching `/customer/equipment/:id` renders `EquipmentDetails` in the same Customer layout and passes the decoded ID to it.
- `/customer/my-bookings` renders `MyBookings`; `/customer/my-bookings/:id` renders `BookingDetails` and passes its booking ID.
- `/customer/book-equipment` renders `BookingRequest`; its `equipmentId` query parameter selects the machine passed from Equipment Details.
- `/customer/profile` renders `CustomerProfile` inside the shared Customer layout.
- `/customer/notifications` renders the Customer notifications feed and shows its unread count in the Customer sidebar.
- `/customer/ai-pricing` renders the Customer Rental Price Estimator (the menu label is Price Estimator).
- `/customer/ai-assistant` renders `CustomerSupportChatbot` (the menu label is Support Chat).
- `/customer/payments` renders `CustomerPayments` with sample payment and invoice records.
- `/customer/documents` renders `CustomerDocuments` with filtered, searchable sample records.
- `/customer/help-support` renders customer FAQs, rental guidance, a sample support form, and request history.
- The `for` loop checks each role's route records. `.find(...)` returns the record whose `path` matches.
- When a match exists, the app passes the role, all routes, active path, and child placeholder into `PortalLayout`.
- The final `<main>` is the fallback for an unknown URL.

This is a simple route lookup, not a full routing library. **Implemented.**

`CustomerHelpSupport.jsx` filters FAQs by topic, opens and closes FAQ answers, validates the required subject/category/message, and displays a confirmation after submission. It adds the request to page history and attempts to keep it in this browser's local storage. This is sample behavior only; it does not send a support ticket to a real team or database. Contact details and history examples are clearly marked as samples. **Partially Implemented.**

## Route data files

`features/admin/adminRoutes.js` and `features/customer/customerRoutes.js` export arrays. Each entry stores `path`, `label`, `title`, `reference`, and `description`. Example:

```js
{ path: '/admin/dashboard', label: 'Dashboard', title: 'Admin dashboard',
  reference: 'mechvo_admin_dashboard_2', description: 'Fleet activity...' }
```

The route object is configuration data. The `reference` is the name of a Stitch export folder; it is not a live image or component import. The arrays currently define 13 Admin and 11 Customer destinations. All listed Customer destinations and the Admin Dashboard render feature pages; the remaining Admin destinations show placeholders. Navigation configuration is **Implemented as a scaffold**, not access control.

The Admin dashboard uses `adminDashboardData.js` for clearly labeled sample data. `AdminDashboard.jsx` draws revenue bars and a fleet-mix donut with HTML/CSS, lists sample booking and activity records, and links to existing Admin destinations. Its metrics and actions are not connected to real management data. The desktop reference is `mechvo_admin_dashboard_2`; the mobile reference is `mechvo_admin_dashboard_mobile`. **Partially Implemented.**

## `frontend/src/layouts/PortalLayout.jsx`

- `roleLabels` converts the internal role values to visible names.
- The outer `portal-shell` is the shared app frame.
- The brand link returns to `/login`.
- The `<nav>` maps over route data to make one link per route.
- A matching link receives `is-active` and `aria-current="page"`, so people and assistive technology can identify the current page.
- `{children}` is where the page content goes. This is the reusable layout pattern.
- “Back to login” is navigation only; it does not end an authenticated session because no session exists.

`PortalLayout.css` provides the desktop sidebar and a narrow-screen horizontal navigation bar using a media query. **Implemented as a scaffold.**

## `frontend/src/components/ModulePage.jsx`

This reusable component receives one `route` object. It displays the route label, title, short description, and Stitch folder name. The final note explicitly says the page is only a placeholder. It does not load business data. **Implemented as a placeholder, not as a completed module.**

## `frontend/src/pages/Login.jsx` and `Login.css`

`useState('client')` remembers which role option is selected. `setRole` changes it when a role button is clicked. A second state value, `showPassword`, switches the password field between `password` and `text`. `handleSubmit` stops the browser's default form reload, then sends the selected Customer role to `/customer/dashboard` or Admin role to `/admin/dashboard`. This is frontend-only navigation, not credential checking or authentication. The Create Account link opens `/register`.

The JSX contains accessible labels, email/password inputs, a password visibility button, role buttons, footer links, and a security information card. The local logo is served from `/mechvo-logo.png`. `Login.css` defines colors, layout, focus states, and responsive breakpoints. Some links use placeholder fragments such as `#forgot-password`; those destinations are not implemented. The screen is **Implemented as UI only**; authentication and forgot password are **Not Implemented**.

## `frontend/src/pages/Registration.jsx` and `Registration.css`

`App.jsx` renders this page at `/register`. It follows the Stitch `mechvo_create_your_account` design: logo and heading, required name/email/phone/password/confirm fields, optional equipment category buttons, terms checkbox, submit button, and trust footer. React state controls the form values, field errors, password visibility, selected categories, and demo success view. Submit checks the entered values in the browser. On valid input it displays a sample success panel; it does not call a backend or save an account. The Log in link returns to `/login`. The CSS recreates the Stitch colors, type, card, spacing, and small-screen layout. **Implemented as frontend-only behavior.**

## `frontend/src/features/customer/AvailableEquipment.jsx`, `equipmentData.js`, and `AvailableEquipment.css`

The catalog page follows the desktop `mechvo_available_equipment` export and adapts its cards for narrow screens using the mobile export as a visual reference. `equipmentData.js` contains eight sample equipment records and the image URLs used by the Stitch HTML. The page uses React state for search text, category, price, and availability. Search checks machine name, category, code, and description. Price choices filter or sort the sample array; category chips and availability select narrow the results. Reset returns every filter to its default. The count updates with the results.

The page runs inside the shared portal layout. Book Now links to `/customer/book-equipment?equipmentId=...`, carrying the selected sample machine. View Details links to `/customer/equipment/:id`. All catalog records are sample data and are not fetched or saved. **Implemented as a frontend sample catalog.**

## `frontend/src/features/customer/EquipmentDetails.jsx`, `EquipmentDetails.css`, and `equipmentData.js`

`EquipmentDetails` receives the selected equipment ID from the URL and finds the matching item in `sampleEquipment`. For an unknown ID, it displays an equipment-not-found message and a link back to the catalog. For a valid ID, it displays the machine image/gallery, category, name, code, availability, description, existing sample specs, and daily price. The Caterpillar sample includes the additional gallery images from the Stitch details export; other equipment uses its catalog image. Similar items link to their own ID routes. Book Now passes the equipment ID to the request form. The desktop/mobile design references are `mechvo_equipment_details` and `mechvo_equipment_details_mobile`. **Implemented with sample data only.**

## `frontend/src/features/customer/MyBookings.jsx`, `BookingDetails.jsx`, `MyBookings.css`, and `bookingsData.js`

`MyBookings.jsx` shows a responsive list based on the `mechvo_my_bookings` desktop and `mechvo_my_bookings_mobile` Stitch exports. Its status tabs count and filter All, Pending, Approved, Rejected, and Completed sample records. Search checks booking ID, equipment name/code, and job site. The category selector and Reset button also work. Each card shows its booking ID, image/name, date range, duration, daily rate, total price, and status. The existing Customer sidebar link already points to `/customer/my-bookings`.

`BookingDetails.jsx` reads the selected booking ID from `/customer/my-bookings/:id`. It shows the selected equipment and booking dates, site, specs, status, and price breakdown. There was no separate customer booking-details Stitch folder, so this screen follows the detail modal included in the My Bookings desktop export. `bookingsData.js` is browser-only example data joined to the equipment samples in `equipmentData.js`; it is not an API or database. **Implemented as frontend sample behavior; real booking data and edits are Not Implemented.**

## `frontend/src/features/customer/BookingRequest.jsx`, `BookingRequest.css`, and `bookingsData.js`

The page follows the `mechvo_book_equipment` desktop and `mechvo_book_equipment_mobile` exports. It reads the selected equipment ID from the query string, displays that machine's photo/category/daily price, and also allows choosing another sample machine. The browser checks required contact/location/address fields and verifies that the end date is after the start date. It calculates rental days from the date difference and shows an estimate using the daily rate plus the Stitch design's flat $150 delivery estimate. Extra notes are optional.

Submitting creates a Pending Review sample booking with an ID and stores it in browser `localStorage`. `readBookings()` combines those browser samples with the built-in sample records, so My Bookings can list and open the new request. This storage is limited to this browser; clearing browser data removes it. It is not a permanent database save, online submission, availability confirmation, or staff approval. **Booking request UI and sample behavior: Partially Implemented. Backend/API and database save: Not Implemented.**

## `frontend/src/features/customer/CustomerProfile.jsx` and `CustomerProfile.css`

This page follows the `mechvo_customer_profile` desktop and `mechvo_customer_profile_mobile` designs. It shows a customer photo (with initials if the image cannot load), name, email, mobile number, optional company, and delivery address. Select **Edit Profile** to enable the fields, then **Save Changes**; browser validation checks required fields and email format. The sample profile is kept in this browser's `localStorage` so it remains after refreshing the page.

The Change Password section checks that fields are filled, the new password has at least eight characters, and the confirmation matches. It only displays a demo message and clears the entered values. It does not verify the current password or change/store a real password because login/authentication is not connected. **Profile editing: Partially Implemented with browser-only sample data. Authentication/password change: Not Implemented.**

## `frontend/src/features/customer/CustomerNotifications.jsx`, `CustomerNotifications.css`, and `notificationsData.js`

This page follows `mechvo_notifications_1` on desktop and `mechvo_customer_notifications_mobile_with_smart_reminders` on mobile. The other desktop export `mechvo_notifications_2` is a fleet operations/telematics screen, so it is not used for the Customer feed. The page contains sample booking submission/approval/rejection, delivery and return reminders, payment reminders, and rental updates. Every item displays its date and time and a read/unread state.

The All, Bookings, Payments, and Reminders tabs filter the list and show category totals. Mark as Read/Unread updates one sample message; Mark All as Read updates all messages. The unread count appears above the list and on the Customer sidebar. Read states are stored in this browser's local storage. **Frontend sample behavior: Implemented. Automatic reminders, live notifications, and backend persistence: Not Implemented.**

## `frontend/src/features/customer/CustomerPriceEstimator.jsx` and `CustomerPriceEstimator.css`

This page uses `mechvo_ai_rental_price_prediction` for desktop and `mechvo_ai_rental_price_estimate_mobile` for the simple mobile estimator layout. It selects a machine from `equipmentData.js`, shows that machine's photo and sample daily rate, and lets the customer choose dates and enter a delivery charge. Rental days are the calendar difference between the dates. Rental cost is daily price multiplied by rental days; estimated total adds the entered delivery charge. Dates must have an end date after the start date.

**Implemented:** equipment selection, date duration, delivery input, cost calculation, and link to booking request. The Continue link passes equipment ID, start date, and end date in the URL, and `BookingRequest.jsx` uses those values to prefill its form. **Not Implemented:** AI/ML prediction, live market data, backend, tax calculations, and guaranteed final pricing. The calculation is a simple formula, despite AI-related names in the original desktop Stitch reference.

## `frontend/src/features/customer/CustomerSupportChatbot.jsx` and `CustomerSupportChatbot.css`

The Support Chat route follows the mobile `mechvo_customer_ai_chatbot_mobile` Stitch design. A separate Customer chatbot desktop export was not present; the mobile chat header, sample conversation bubbles, FAQ prompts, and message composer are adapted for wider screens. Customers can type a message or select a frequent question. The page keeps messages in React state for the current page session and Clear Conversation restores the welcome message.

Responses use local keyword rules for equipment, sample prices, booking steps/status, payments, returns, and support contact. Equipment replies read `equipmentData.js`; sample booking status reads the existing browser/demo booking list. Response buttons link to existing equipment, estimator, bookings, notifications, and sample support destinations. **Implemented:** rule-based demonstration only. **Not Implemented:** a real AI model/API, account-specific live status, live support, and backend chat history.

## `frontend/src/features/customer/CustomerPayments.jsx`, `CustomerPayments.css`, and `paymentsData.js`

This page follows the `mechvo_payments_invoices` desktop and `mechvo_payments_invoices_mobile` designs. `paymentsData.js` associates example invoices with existing sample bookings and equipment. The summary cards calculate total invoiced, paid, and outstanding amounts; outstanding includes pending and overdue examples. Filters show All, Paid, Pending, and Overdue invoices, and search checks invoice number, booking ID, and equipment name/code.

**View Invoice** opens a sample invoice preview. **Print / Save as PDF** uses the browser print dialog and prints only the invoice sheet. The records and totals are demonstration data; no real payment details are collected and no payment gateway, transfer, receipt, or database operation is connected. **Frontend sample page: Implemented. Real payment processing: Not Implemented.**

## `frontend/src/features/customer/CustomerDocuments.jsx`, `CustomerDocuments.css`, and `documentsData.js`

There is no dedicated Customer Documents Stitch export. The page takes its visual cues from the related Admin contract management desktop/mobile exports, the mobile booking confirmation, and the Customer invoice design. It presents sample rental agreements, booking confirmations, quotations, invoices, delivery records, and return records with document number, booking ID, date, equipment, and status. Type filters and search work.

**View Document** opens a printable sample sheet. **Download** creates a plain-text sample record. Both clearly state that the data is for demonstration only. Rental agreement samples are only a cover/summary and contain no legal terms, signatures, or obligations. **Frontend sample library: Implemented. Real legal documents, uploaded files, backend storage, and signature workflows: Not Implemented.**

## `frontend/src/features/customer/CustomerDashboard.jsx`, `dashboardData.js`, and `CustomerDashboard.css`

The dashboard follows the desktop `mechvo_customer_dashboard_2` export and mobile `mechvo_customer_dashboard_mobile` export inside the shared Customer layout. `dashboardData.js` contains sample profile, booking, reminder, notification, and monthly activity records. The four summary numbers are calculated from the sample booking list. Recommended equipment reuses `equipmentData.js`, and its View Details links open `/customer/equipment/:id`. Browse Equipment and My Bookings link to existing routes. The activity bars and payment/notification cards use sample data. **Implemented as a responsive frontend dashboard; it does not fetch or save information.**

## Other current source files

- `src/index.css`: basic global sizing, font smoothing, and inherited button/input fonts. **Implemented.**
- `src/App.css`: contains styles from the original Vite starter, but `App.jsx` does not import it. **Present but not used by the current app.**
- `src/assets/hero.png`, `react.svg`, and `vite.svg`: starter assets. They are not used by the current MECHVO route screens.
- `vite.config.js`: enables the React plugin. **Implemented.**
- `package.json`: defines `dev`, `build`, `lint`, and `preview` commands. React and React DOM are runtime dependencies. No router, API client, chart library, or backend package is currently declared.


## Admin Equipment Management code update

`frontend/src/features/admin/AdminEquipment.jsx` renders the Admin equipment inventory. It filters the sample records by name, ID, brand, model, category, and availability. The form collects name, ID, category, brand/model, description, daily/weekly/monthly prices, condition, availability, specifications, operating hours, and an image preview. Add and edit replace React state and attempt a browser `localStorage` save. Delete asks for browser confirmation first. If storage is blocked or full, the change only lasts in page state and a message explains that.

`adminEquipmentData.js` adapts the existing Customer equipment samples into Admin sample inventory fields. `AdminEquipment.css` provides the card grid, form, filters, and phone layouts. The AI Equipment Image Recognition box accepts an image and displays a fixed example category/confidence after the button is pressed. The selected image is not analyzed; the code only marks where a future secured TensorFlow/Keras API could connect. **Page: Partially Implemented; real model/API: Not Implemented.** `/admin/equipment` now renders this page from the existing Admin sidebar and dashboard link.

## Admin Customer Management code update

`frontend/src/features/admin/AdminCustomers.jsx` renders the customer directory at `/admin/customers`. Search checks customer name, company, email, phone, and ID. Status tabs filter Active, Inactive, and Pending records. Add/Edit forms validate required fields and email format using browser form controls. View opens a details panel with sample booking/rental history and payment totals. Activate/deactivate changes the sample account status; deactivation asks for confirmation.

`adminCustomersData.js` contains sample customers and browser `localStorage` helpers. `AdminCustomers.css` contains the desktop table and responsive mobile-card layout. Changes are only browser demo data and can disappear if storage is unavailable or cleared. Payment balances and rental records are examples, not live account information. **Partially Implemented.**

## Admin Booking Management code update

`frontend/src/features/admin/AdminBookings.jsx` renders `/admin/bookings` inside the shared Admin layout. It filters independent Admin sample bookings by ID, customer, equipment, and status. The details panel displays the request, computed date duration and daily-rate estimate, available equipment choices, and a sample history. Pending requests can be approved or rejected with a required reason. Approved requests can receive an available sample machine, then be marked Active and Completed. Changes attempt to save to browser `localStorage`.

`adminBookingsData.js` contains the separate sample booking list and available-machine list. It does not import or update Customer Portal bookings. `AdminBookings.css` supplies the desktop table, mobile cards, and responsive detail drawer. Sample statuses and histories are demonstrations only. **Partially Implemented.**

## Admin Quotation Management code update

`frontend/src/features/admin/AdminQuotations.jsx` renders `/admin/quotations`. It reads quotation data from `adminQuotationsData.js`, sample customers from `adminCustomersData.js`, and sample equipment from `adminEquipmentData.js`. The form calculates duration and rental amount for daily, weekly, or monthly periods, adds transportation/mobilization/other charges, subtracts discount, and applies tax to the discounted subtotal. Weekly and monthly periods round up to full billing periods. Required fields and date order are checked in the browser.

The page supports status filtering, search, create/edit, view, and delete with confirmation. The details panel renders a printable MECHVO sample quotation; the print stylesheet hides the rest of the page. Quote changes use React state and attempt to persist in browser `localStorage`. Customer and machine options are sample records; this is not a server connection. **Partially Implemented.**

## Admin Rental Contract Management code update

`frontend/src/features/admin/AdminContracts.jsx` renders `/admin/contracts` within the shared Admin layout. Its list supports search, status filters, View, Edit, and Delete with confirmation. The form generates a unique contract ID on save and can prefill customer, equipment, dates, and amount from an accepted quotation in the sample quotation list. Without an accepted quotation, sample customer and equipment selections are available. Rental duration and total are calculated in browser state.

`adminContractsData.js` provides sample contracts, status values, date/expiry helpers, and browser `localStorage` functions. Active contracts ending within 30 days appear in the sample renewal reminder area. The print view includes the MECHVO logo, sample terms, date/amount details, and repeated notices that it is not a legal agreement or signed document. **Partially Implemented.**

## Admin Equipment Mobilization & Return code update

`frontend/src/features/admin/AdminMobilization.jsx` renders `/admin/mobilization`. The page filters separate sample logistics records through Pending Dispatch, Dispatched, Delivered, Active Rental, Return Pending, and Returned. **Assign Approved Booking** reads the Admin sample booking list and Admin sample equipment list, then creates a separate mobilization record; it does not change the booking record.

The details drawer supports driver/operator edits, transport and mobilization charges, pre-dispatch checklist, image upload previews, manual status progression, actual return date, return checklist, damage/missing-parts notes, remarks, and additional charges. Uploaded inspection images are limited to 1 MB each for browser storage. `adminMobilizationData.js` contains sample data and local-storage helpers; `AdminMobilization.css` provides responsive cards, drawer, and mobile layouts. Status changes are manual samples. No GPS, carrier, dispatch, notification, or server integration exists. **Partially Implemented.**
## Admin Rental Operations & Timesheets

`frontend/src/features/admin/AdminOperations.jsx` renders the Admin `/admin/operations` route inside the shared portal layout. It provides operation status filters, search by equipment/booking/operator/customer, and Daily/Weekly/Monthly history filters. A daily entry form accepts working date, site, operator/contact, start/end time, overtime, fuel, idle hours, breakdown downtime and notes. `calculateHours` in `adminOperationsData.js` calculates the shift duration, including a shift that passes midnight. Summary cards add the hours from sample records.

`adminOperationsData.js` supplies clearly labelled sample records and safe browser `localStorage` helpers. `AdminOperations.css` provides the desktop table and smaller-screen cards. Approval values are only sample labels; there is no customer approval workflow or live equipment tracking. **Partially Implemented.**
## Admin Maintenance Management

`frontend/src/features/admin/AdminMaintenance.jsx` renders `/admin/maintenance` inside the shared Admin layout. The summary cards count the Admin sample equipment and the sample maintenance statuses. Search checks equipment name/ID; status tabs filter Scheduled, In Progress, Completed, and Overdue. The Schedule Maintenance and Report Breakdown forms select equipment from the Admin equipment sample records and collect service dates, type, operating hours, expenses, provider, repair details, remarks, and document/image attachments. View opens maintenance details and history. Status changes update the browser demo record.

`adminMaintenanceData.js` contains sample service history, equipment access, and predefined risk examples. `AdminMaintenance.css` provides desktop records and mobile cards. Attachments are image/PDF preview data stored in browser local storage where available. The AI-style section uses fixed demo values and is not connected to a prediction model. **Partially Implemented.**
## Admin Payments & Invoice Management

`frontend/src/features/admin/AdminPayments.jsx` renders `/admin/payments` in the shared Admin layout. Summary cards add invoice totals, sample payments, outstanding balances, and overdue balances. Search checks payment IDs, invoice numbers, customer/company, and booking ID. Status filters derive Paid, Pending, Partial, or Overdue from the invoice balance and due date.

The invoice form selects from Admin sample customers and equipment, calculates rental days and charges, then applies discount and tax. It generates an invoice number when saved. The invoice details view lists payment history, supports recording a full or partial sample payment using Cash, Bank Transfer, Card, or Other, and provides a print-friendly MECHVO invoice. Edit and delete actions are available; delete asks for confirmation.

`adminPaymentsData.js` holds the sample ledger, calculation helpers, status calculation, and safe `localStorage` helpers. `AdminPayments.css` styles the desktop table, responsive mobile cards, forms, and print view. No real financial transaction occurs. **Partially Implemented.**
## Admin Reports & Analytics

`frontend/src/features/admin/AdminReports.jsx` renders `/admin/reports` within the shared Admin layout. Date-range buttons change the sample summary totals. CSS bar charts display monthly revenue, booking trends, equipment comparisons, and example forward estimates. Other panels show sample customer activity, payment balances, maintenance cost, and rental income versus estimated expenses. The report list supports search and category filters; Export Report and row download create CSV files in the browser, and Print Report opens the browser print dialog.

`adminReportsData.js` contains the demonstration chart series, report rows, asset performance examples, and demand/revenue/profit forecasts. These figures are fixed sample data. No predictive model, live database, or accounting ledger is read. **Partially Implemented.**
## Admin Notifications & Reminders

`frontend/src/features/admin/AdminNotifications.jsx` renders the Admin `/admin/notifications` page. Summary cards count total, unread, read, and important sample alerts. Search, category, and read-state controls filter the list. A notification can be opened for detail, marked read/unread, flagged important, or deleted after confirmation. Reminder controls support create/edit/delete, title, description, category, due date/time, priority and status, plus Upcoming/Completed/Overdue views and a Complete action.

`adminNotificationsData.js` stores separate Admin demo notifications and reminders in browser local storage. It exposes an Admin-only unread count and dispatches `mechvo-admin-notifications-changed`. `PortalLayout.jsx` listens for that event and shows the Admin notification count in its sidebar; Customer counts continue to use the separate Customer notification data and event. **Partially Implemented:** these are browser-only samples; no notification delivery service exists.
## Admin Profile

`frontend/src/features/admin/AdminProfile.jsx` renders `/admin/profile` inside the shared Admin layout. It shows a sample admin identity, ID, contact information, role, department, depot, and joining date. Edit Profile enables validated fields; Save Changes stores the editable profile and optional image preview in browser local storage, while Cancel restores the saved values. Image uploads accept images up to 500 KB for the demo.

The password form checks the entered fields in React memory, supports show/hide controls, and checks a minimum length and matching confirmation. It clears those values after the demo check and never saves them. Log Out confirms and returns to `/login`, matching the existing shared layout destination. **Partially Implemented:** there is no real Admin authentication, password update, or two-step verification.
## Admin AI Assistant chatbot

`frontend/src/features/admin/AdminChatbot.jsx` renders the Admin chatbot at `/admin/chatbot`. It displays an initial welcome, suggested questions, Admin/assistant message bubbles, a typing indicator, and a message input. Empty messages show an inline prompt. Clear Chat asks for confirmation and restores the welcome message. Conversation history is stored in `sessionStorage` for the current tab session.

The response rules read the existing Admin sample bookings, equipment, maintenance records, and invoices. The popular-equipment answer uses the fixed sample report performance table. Responses link to related Admin pages and clearly describe these as demo records. Unsupported questions receive a scope explanation. `AdminChatbot.css` styles the responsive conversation and suggested-question layout. The assistant is rule-based; it does not connect to an LLM or AI service. **Partially Implemented.**
