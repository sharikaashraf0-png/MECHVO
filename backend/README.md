# MECHVO Backend Starter

This folder contains the MECHVO Python and FastAPI backend. It includes a
database connection setup using SQLAlchemy and the psycopg PostgreSQL driver,
the application tables, and authentication routes. The optional customer
equipment assistant connects to Gemini when its backend key is configured.

## Configure PostgreSQL

Open `backend/.env` in a text editor. Replace `YOUR_PASSWORD_HERE` with the
password for the local PostgreSQL `postgres` user. Keep the rest of the URL as
provided for the `mechvo_db` database. If your password contains URL-reserved
characters such as `@`, `/`, `:` or `#`, encode those characters in the URL
(percent-encoding) so the connection URL can be read correctly. Do not share or
commit this file; it is excluded by the project `.gitignore`.

The configured URL uses `postgresql+psycopg`, which tells SQLAlchemy to use the
psycopg driver to talk to PostgreSQL. `app/database.py` loads the URL from
`.env` and creates the SQLAlchemy engine. The engine does not connect until an
endpoint asks it to do so.

## Set up the backend (Windows PowerShell)

Open PowerShell in the `backend` folder and create a virtual environment:

```powershell
python -m venv .venv
```

Activate it and install the packages:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

### Windows application-control compatibility for SQLAlchemy

SQLAlchemy's normal Windows wheel contains optional compiled Cython modules.
If Windows Application Control blocks one of those modules, install the same
SQLAlchemy version as a pure-Python build. This does not change Windows
security settings and does not change SQLAlchemy's Python API. Run these
commands from the `backend` folder:

```powershell
$env:DISABLE_SQLALCHEMY_CEXT = "1"
python -m pip install --force-reinstall --no-deps --no-binary=SQLAlchemy SQLAlchemy==2.1.9
Remove-Item Env:\DISABLE_SQLALCHEMY_CEXT
```

The environment setting tells SQLAlchemy's supported build process to leave
out its optional compiled extensions. The package then uses its Python
implementations. If the install command fails before the final line, clear the
temporary setting with `Remove-Item Env:\DISABLE_SQLALCHEMY_CEXT` before
continuing.

Check that SQLAlchemy and the FastAPI app import successfully:

```powershell
python -c "import sqlalchemy; print(sqlalchemy.__version__)"
python -c "from app.main import app; print('FastAPI app import OK')"
```

## Authentication setup

The authentication routes need a private signing key named `SECRET_KEY`. Make
a random value with this command (it prints the key only in your terminal):

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Add the generated value as a new line in your local `backend/.env` file:

```text
SECRET_KEY=paste-your-generated-value-here
```

Do not share or commit this value. The API refuses to issue or verify tokens if
the key is missing or shorter than 32 characters.

Authentication endpoints are `POST /auth/register`, `POST /auth/login`, and
`GET /auth/me`. Login returns a bearer token that can be entered using the
Authorize button in FastAPI's `/docs` page.

Password reset uses `POST /auth/password-reset/request` and
`POST /auth/password-reset/confirm`. To enable delivery, configure
`FRONTEND_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM_EMAIL` in
`backend/.env`. Set `SMTP_USERNAME` and `SMTP_PASSWORD` together when the mail
provider requires authentication. The default uses STARTTLS; for implicit TLS,
set `SMTP_USE_SSL=true` and `SMTP_USE_STARTTLS=false`. Reset links expire after
30 minutes. Without these settings the request endpoint returns a clear
configuration error and does not claim that an email was sent.

When you are ready to run the API, start it with:

```powershell
python -m uvicorn app.main:app --reload --reload-dir app
```

`--reload-dir app` limits automatic reload watching to the backend source
folder, so changes inside `.venv` do not repeatedly restart the server.

Then open `http://127.0.0.1:8000/` for the welcome message,
`http://127.0.0.1:8000/health` for the application status, or
`http://127.0.0.1:8000/db-health` to run the safe `SELECT 1` database check.
FastAPI also provides interactive API documentation at
`http://127.0.0.1:8000/docs` while the server is running.

Use `/db-health` to check the database connection. The authentication setup
does not create or change database tables.

## Private booking documents

Document metadata is stored in PostgreSQL after applying
`migrations/004_add_documents.sql`. This migration is additive and is not run
automatically by the application. Back up the database and apply it through
your normal database change process before enabling the document endpoints.

Uploaded file contents are stored outside the frontend's public directory. By
default, files are written to `backend/private_documents`. To use a different
location, set `MECHVO_DOCUMENT_STORAGE_DIR` to an absolute private directory
outside the MECHVO project directory. Custom paths inside the project
directory and paths inside `frontend/public` are rejected. Keep the storage
directory private and include it in your secure backup and persistence plan.
The API never returns its filesystem path.

## Customer equipment assistant (Gemini)

The customer-only `POST /customer-assistant/chat` endpoint calls Google's
Gemini `generateContent` REST API from FastAPI. The default model is
`gemini-4-hydrogen`; set `GEMINI_MODEL` to another currently supported text
model if needed. The API key remains on the backend and is sent only in the
Google API request header.

If `backend/.env` already exists, add these variables to it without replacing
its database or authentication settings:

```text
GEMINI_API_KEY=your-Google-AI-Studio-key
GEMINI_MODEL=gemini-4-hydrogen
```

`backend/.env.example` contains blank, safe defaults. Never commit the real key
or place it in a frontend environment variable. Restart FastAPI after changing
the backend environment. When the key is absent, the endpoint returns a setup
message and does not call Gemini. Chat history stays in customer browser memory;
the API does not save conversations to the database.

## Booking-status notification schema update

Booking status notifications are stored in a new `notifications` table. Apply
this schema update before using the notification endpoints. This project does
not currently use Alembic; `create_tables.py` uses SQLAlchemy's
`Base.metadata.create_all()` to create missing tables without dropping or
altering existing tables or records.

Back up the PostgreSQL database first. Then, from PowerShell in the `backend`
folder, run:

```powershell
.\.venv\Scripts\python.exe create_tables.py
```

The script is safe to rerun. Verify that the table exists with PostgreSQL:

```sql
SELECT to_regclass('public.notifications');
```

The expected result is `notifications`. Do not run this setup step while a
deployment is using an outdated application version that does not include the
notification model.

## Rental Request quotations and documents

Before deploying request-linked quotations and documents, back up PostgreSQL
and apply `migrations/018_rental_request_quotation_documents.sql`. It adds
request ownership to existing document and quotation records, enables the
`quotation_sent` request status, and allows the corresponding customer
notification. The migration does not rewrite existing bookings, requests,
documents, or quotations and is not run automatically.

## Rental Request estimated delivery dates

Before deploying the Rental Request estimated-delivery-date workflow, back up
PostgreSQL and apply `migrations/019_quotation_estimated_delivery_date.sql`.
It adds the nullable estimated delivery date to quotations and enables
customer notifications when an already-confirmed estimate changes. A converted
Booking exposes the date from its linked quotation; no duplicate Booking or
Mobilization date column is added. The migration is not run automatically.

## Smart rental reminders

FastAPI runs an immediate catch-up reminder scan at startup and scans hourly
while the service is running. Reminder dates use `APP_TIMEZONE` (defaults to
`Asia/Kolkata`). Apply `migrations/014_add_smart_rental_reminders.sql` to the
existing PostgreSQL database before deploying this application version. The
migration extends the existing customer notification status check and adds a
partial unique index so overlapping application instances cannot duplicate a
reminder for the same booking and type. Reminders appear in the existing
customer Notifications page and keep its existing read/unread state.
