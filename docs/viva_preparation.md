# Viva Preparation: 50 Questions and Answers

Answers describe the **current scaffold** honestly. Future plans are marked as planned; do not describe them as completed features.

1. **What is MECHVO?** — It is a planned construction equipment rental management system with Customer and Admin areas.
2. **What problem does it address?** — It aims to organize equipment rental tasks that may otherwise be spread across manual processes or separate tools.
3. **What are the main user roles?** — Customer and Administrator/staff.
4. **What is implemented now?** — A React/Vite app, login UI, role-based navigation scaffolding, and placeholder module routes.
5. **Can a customer make a real booking now?** — No. Booking screens and data handling are not implemented.
6. **Does the login check user credentials?** — No. It is currently a UI only; its submit handler prevents the normal form reload.
7. **What is React?** — A JavaScript library for building user interfaces from reusable components.
8. **What is JavaScript used for here?** — It selects the current route and controls small UI state such as the login role selection.
9. **What is JSX?** — A syntax for describing React UI using markup-like expressions inside JavaScript.
10. **What is a React component?** — A reusable function that returns a piece of the interface, such as `PortalLayout`.
11. **What is a prop?** — A value passed into a component; `role` and `routes` are props of `PortalLayout`.
12. **What is state?** — A value that can change and cause React to update a screen; the login uses it for the selected role.
13. **What is Vite?** — The tool that runs the frontend during development and builds it for production.
14. **What does `main.jsx` do?** — It finds the `root` HTML element and renders the React `App` into it.
15. **What does `App.jsx` do?** — It checks the browser path and chooses login, a module placeholder, or a not-found screen.
16. **How is routing implemented?** — A simple path lookup in `App.jsx` using route arrays; no routing package is installed.
17. **What is a route?** — A URL path connected to a screen, such as `/admin/dashboard`.
18. **What does `adminRoutes.js` contain?** — Admin route metadata: URL paths, labels, titles, descriptions, and Stitch references.
19. **What does `customerRoutes.js` contain?** — The same kind of metadata for Customer placeholders.
20. **What does `PortalLayout` do?** — It draws the shared portal brand, navigation, and content area.
21. **What does `ModulePage` do?** — It shows a page title and Stitch reference and explains that the page is still a placeholder.
22. **What is responsive design?** — A layout that adjusts for different screen sizes; the portal sidebar becomes a horizontal scrollable menu on narrow screens.
23. **What does CSS do?** — It controls the appearance and layout of the page.
24. **What is the purpose of `index.html`?** — It is the browser document containing React's mount point and script entry.
25. **What is an API?** — A defined interface that lets programs exchange requests and responses; MECHVO has no API yet.
26. **Is FastAPI used?** — No. It is a possible future Python backend framework.
27. **Is Python used in this project?** — No backend Python files are currently present.
28. **Is PostgreSQL connected?** — No. Database design is still planned.
29. **Why might PostgreSQL be suitable?** — Rental records have clear relationships, such as customers making bookings for equipment.
30. **What is a primary key?** — A unique identifier for a database row, such as a planned equipment ID.
31. **What is a foreign key?** — A field that links one row to another, such as a planned booking's customer ID.
32. **What is authentication?** — Checking who a user is; it is not implemented by the login UI.
33. **What is authorization?** — Checking what an identified user is allowed to do; route visibility is not security protection.
34. **What is machine learning?** — A way to learn patterns from examples and use them to make estimates or classifications.
35. **Does MECHVO have a trained AI model?** — No. AI screens are design references; models and datasets are not implemented.
36. **What is rental price prediction intended to do?** — Estimate rental prices from relevant equipment, location, and rental information; this is planned.
37. **What is predictive maintenance intended to do?** — Estimate service risk or timing using machine and service data; this is planned.
38. **What is equipment image recognition intended to do?** — Identify a machine or category from an image; this is planned.
39. **What is rental demand prediction intended to do?** — Estimate future rental requests by equipment type and time; this is planned.
40. **How should an ML model be evaluated?** — Compare its predictions with examples it did not train on and report suitable error measures and limitations.
41. **What is a placeholder page?** — A temporary screen used to establish navigation before the real feature is built.
42. **Where are Stitch designs stored?** — In the separate Stitch export folder; the original files are not changed by the React scaffold.
43. **What does `npm.cmd run dev` do?** — Starts Vite's local development server.
44. **What does `npm.cmd run build` do?** — Creates production frontend assets in `frontend/dist`.
45. **What does `npm.cmd run lint` do?** — Runs ESLint to find source code style and common errors.
46. **What is JSON?** — A text format often used to send structured data between an API and a browser.
47. **Why validate data on the backend?** — Browser checks can be bypassed, so the server must enforce important rules itself.
48. **Where should database passwords be stored?** — In secure backend environment configuration or a secret store, never in React browser code.
49. **What would be a sensible next implementation step?** — Confirm requirements and build one end-to-end feature, such as equipment browsing, with API and data only after that design is agreed.
50. **What is the most important limitation to explain in the viva?** — The current version is frontend scaffolding; bookings, persistence, authentication, backend, database, and AI models are not implemented.

## Admin Payments & Invoices feature

**Q: Does the current application process real payments?**  
A: No. The Admin Payments page lets us create sample invoices and record sample payment entries in the browser. It is not connected to a payment gateway or bank.

**Q: How is the invoice amount calculated?**  
A: The page multiplies the daily rental rate by rental days, adds other charges, subtracts the discount, and then applies the tax percentage. It also subtracts recorded sample payments to show the outstanding balance.
## Admin Reports & Analytics feature

**Q: Are the reports connected to the project database?**  
A: No. The current charts and report rows use fixed sample data in a frontend JavaScript file.

**Q: Does the rental demand chart use machine learning?**  
A: No. It displays predefined demo values. A real prediction would need suitable history, a trained and evaluated model, and a backend API.

**Q: Can the Admin export a report?**  
A: Yes. In this frontend demo the browser creates a CSV file from sample values, or opens its print dialog. It is not a server-generated official report.
## Admin AI Assistant

**Q: Is the Admin chatbot connected to a real AI model?**  
A: No. It uses simple keyword rules and sample data. It does not call an LLM or an AI API.

**Q: What can the demo assistant answer?**  
A: It can look up sample pending bookings, maintenance records, unpaid invoices, equipment examples, and the most-rented item in the sample analytics list.

**Q: Where is chat history stored?**  
A: In the current browser tab’s `sessionStorage`. It is not stored in the backend and can be cleared from the chat page.
