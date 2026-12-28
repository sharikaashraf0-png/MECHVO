# Technology Explanation

## Status at a glance

| Technology | Status in this project | Simple explanation |
|---|---|---|
| JavaScript | Implemented | The current app's programming language. |
| React | Implemented | Builds the current screen from reusable UI components. |
| Vite | Implemented | Starts the development server and builds the frontend. |
| Python | Not Implemented | A possible language for the future backend and ML work. |
| FastAPI | Not Implemented | A possible Python framework for future web APIs. |
| PostgreSQL | Not Implemented | A possible relational database; no database is connected. |
| AI/ML | Not Implemented | Proposed future prediction/recognition features; no models are present. |

## JavaScript

JavaScript tells the browser how the page behaves. In this app, files such as `frontend/src/App.jsx` use JavaScript to select a screen based on the browser path. Variables hold values, functions perform actions, arrays hold route records, and `if` statements choose what to render. JSX is a React-friendly way to write markup inside JavaScript.

Example from the project:

```js
const currentPath = window.location.pathname.replace(/\/$/, '') || '/'
```

This reads the current URL path, removes a trailing slash, and uses `/` if the result is empty.

## React

React is a JavaScript library for making user interfaces from components. A component is a reusable function that returns JSX. In MECHVO, `PortalLayout` draws common navigation around different placeholder pages. `ModulePage` displays the selected title and design reference.

React state is a value that can change while a component is open. The existing `Login.jsx` uses `useState` for the selected role and whether the password is visible. React updates the screen when those values change.

## Vite

Vite is the frontend development and build tool. The `dev` script starts a local development server with fast refresh. The `build` script creates production files in `frontend/dist`. Vite does not implement MECHVO's rental rules; it helps run and package the frontend.

## Python (planned)

Python is a general-purpose programming language often used for server code and data science. It is not installed as a project dependency here, and this repository currently has no Python backend files. If selected later, it could hold API endpoints and ML training/inference code.

## FastAPI (planned)

FastAPI is a Python framework for creating HTTP APIs. An API is a set of URLs that another program can call to request or update data. In a future design, React might send a request such as `GET /api/equipment` and FastAPI might return JSON. This request is an example only; that endpoint does not exist yet.

## PostgreSQL (planned)

PostgreSQL is a relational database. It stores information in tables with rows and columns and can connect related records through keys. It is not installed or configured in this project. The planned tables are described in `database_explanation.md` and must not be mistaken for a live schema.

## AI and machine learning (planned)

Machine learning (ML) uses examples to train a model to recognize patterns and make estimates. A model needs suitable data, evaluation, and monitoring. MECHVO currently contains no dataset, training pipeline, model file, or inference API. The proposed use cases are discussed in `ai_ml_explanation.md`.

## How the technologies could work together later

```mermaid
flowchart LR
  U[Browser] --> R[React and JavaScript]
  R -. future HTTP API .-> F[FastAPI in Python]
  F -. future queries .-> P[(PostgreSQL)]
  F -. future inference .-> M[ML model]
```

Only the Browser-to-React portion is present. Dashed connections are planned.

