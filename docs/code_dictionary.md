# Code Dictionary

Simple explanations of words used in this project.

| Term | Meaning | MECHVO example |
|---|---|---|
| API | A defined way for programs to ask one another for information or actions. | A future React app could ask a FastAPI server for equipment. Not built yet. |
| Array | An ordered list of values. | `adminRoutes` is an array of route objects. |
| Backend | Server-side code that applies rules and works with stored data. | Not present in this project yet. |
| Boolean | A value that is either `true` or `false`. | `showPassword` controls whether the password text is visible. |
| Component | A reusable piece of a React screen. | `PortalLayout` is shared by Customer and Admin pages. |
| CSS | Rules that control how HTML/React elements look. | `PortalLayout.css` styles the portal navigation. |
| Database | Organized long-term storage for information. | PostgreSQL is planned, not connected. |
| DOM | The browser's structured representation of the HTML page. | `createRoot` attaches React to the `root` DOM element. |
| Export | Make a value/function available to another file. | `export const customerRoutes` lets `App.jsx` import the list. |
| FastAPI | A Python framework for building APIs. | Planned; not installed or used. |
| Function | A named set of instructions that can run. | `App()` returns the current React screen. |
| HTTP | A common protocol browsers use to communicate with servers. | Future frontend/backend requests would use HTTP. |
| JSX | Syntax that lets React UI markup appear in JavaScript. | `<ModulePage route={route} />` is JSX. |
| Key | A stable identifier React uses when rendering a list. | `key={route.path}` identifies each navigation link. |
| ML model | A program trained from examples to make a prediction. | No MECHVO model exists yet. |
| Module | A related group of code or features. | `features/admin` contains Admin route data. |
| Object | A group of named values. | Each route object has `path`, `label`, and `reference`. |
| PostgreSQL | A relational database system. | Planned storage; not configured. |
| Props | Values passed from one React component to another. | `role` and `routes` are props to `PortalLayout`. |
| React | A JavaScript library for user interfaces. | It renders the current portal screen. |
| Responsive design | A layout that adjusts to different screen widths. | The portal navigation changes on narrow screens. |
| Route | A URL path linked to a screen. | `/admin/dashboard` selects the Admin placeholder. |
| State | A value a component remembers and can change. | Login stores the selected role in React state. |
| Vite | A tool to run and build frontend code. | `npm.cmd run dev` starts Vite. |
| Placeholder | Temporary screen or content awaiting a real feature. | `ModulePage` labels itself as a placeholder. |
| Validation | Checking that data follows required rules. | Browser email input checks basic format; server validation is not built. |
| Primary key | A value that uniquely identifies a database row. | A planned `equipment.id`. |
| Foreign key | A value linking one database row to another. | A planned `bookings.customer_id`. |
| JSON | A text format for structured data. | A future API could return equipment as JSON. |
| Build | Prepare frontend files for deployment. | `npm.cmd run build` writes to `frontend/dist`. |

