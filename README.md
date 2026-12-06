# AURA Student Companion

AURA is a student workspace for planning coursework, running focus sessions, tracking habits, and reviewing study activity. The first visit opens an editable demo with a sample student, Alex Morgan. Personal accounts start with an empty workspace.

## Run the full app locally

Use Python 3.12 and Node.js 22.12 or newer. From the project root on macOS or Linux, run the following.

```sh
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
npm ci --prefix web
npm run build --prefix web
uvicorn backend.main:app --port 3000
```

Open http://localhost:3000. The demo, local study guide, and 3D focus studio work immediately. To run the web frontend separately, use `npm run dev --prefix web`. Set `VITE_API_URL` to the backend origin and allow the frontend origin in `CORS_ORIGINS` for account features.

## What works

- **Overview** shows open and overdue priorities, daily completion, focus time, habit streaks, and deadline reminders. Search pages, courses, tasks, and habits with the search button or Ctrl/Cmd + K.
- **Academic planner** supports creating, editing, completing, filtering, and deleting academic tasks and managing courses. Select a calendar date to see its deadlines. Deleting a course moves its tasks to Personal.
- **Focus studio** includes configurable sessions, task selection, pause and resume, ambient sound, and session history. A timer uses wall-clock time and survives a reload. Save the session when it finishes, or end it early to record elapsed time. Drag the planet to adjust its rings and spin. Arrow keys rotate it, and Home resets the view. A rendered poster appears on devices without WebGL.
- **Habits and check-ins** support daily completion, seven-day history, energy ratings, and optional reflections. Students can edit or delete their records.
- **Insights** uses saved sessions and task records to calculate weekly study time and course completion. Click a bar to inspect a day.
- **Ask AURA** offers local, rules-based planning in the demo and when Gemini is unavailable at setup. A configured personal account can use Gemini tutoring. The student explicitly chooses whether to include their next five open tasks. Study preferences can be added, reviewed, disabled, and deleted in Settings.

## Accounts and services

Copy `.env.example` to `.env` for local configuration. Generate an independent session secret using `python -c "import secrets; print(secrets.token_urlsafe(48))"` and set `AURA_SESSION_SECRET`. Start the backend with `uvicorn backend.main:app --port 3000 --env-file .env`.

Configure SMTP to send verification and password reset emails. Set `SMTP_HOST`, `SMTP_FROM`, and `SMTP_PORT` (587 uses STARTTLS and 465 uses implicit TLS). For authenticated SMTP, also set `SMTP_USER` and `SMTP_PASSWORD`. Use a sender address authorized by the provider. Local developers can explicitly set `AURA_DEV_MODE=true` with no SMTP host to read one-time codes in the local server terminal. Keep that value false on hosted services.

Gemini uses a server-side `GEMINI_API_KEY` and configurable `GEMINI_MODEL`. Select a model available to your Google account. Student-controlled preferences are implemented in AURA. ChatSorter remains a future integration.

## Deploy when ready

### Render full-stack

Import the repository as a Render Blueprint and review `render.yaml`. The blueprint uses a **paid Starter service with a persistent disk**. The FastAPI service serves the built web app, API, and SQLite storage on the same origin. Render provisions the session secret. Add your SMTP settings and Gemini key to the service environment to enable signup, recovery, and tutoring. Choose and test your own backup and restore process before inviting students. An existing PostgreSQL database can also be used by setting `DATABASE_URL` and omitting the SQLite disk.

### Vercel frontend

Set the Vercel project root directory to `web` and select the Vite framework. The build uses `npm run build` and publishes `dist`. Leaving `VITE_API_URL` empty runs the browser demo on Vercel. For accounts, run the FastAPI backend on Render, set `VITE_API_URL` to its HTTPS origin in Vercel, and set `CORS_ORIGINS` on the backend to the exact Vercel or custom-domain origin. Rebuild the frontend after changing its variables. Passwords, SMTP credentials, and Gemini keys belong only on the backend.

### Expo client

The `mobile` project opens the same responsive workspace in the native WebView. From that directory, run `npm ci`, set `EXPO_PUBLIC_WORKSPACE_URL` to the HTTPS address of the built app, and run `npm start`. A phone needs a reachable address. The Expo web entry opens the web app directly. The optional native wrapper targets the uploaded project's Expo SDK 53. A store release will require native signing and device testing.

## Data and privacy

Guest data lives in local browser storage. Clearing site data removes the demo edits. Account workspaces are scoped to a student ID on the backend. The web login token stays in session storage and expires after 12 hours. Password resets invalidate old sessions. Account writes use a revision number to detect conflicting edits. Active timers are device-local and per workspace.

Only the configured Gemini mode sends messages, recent chat history, enabled preferences, and explicitly selected task context to Google. Reflections are excluded from the AI request. The chat view keeps the current conversation in memory and clears it when closed. SMTP sends email addresses and short-lived codes to the configured mail provider. Passwords use Argon2. Domain filtering checks an email address but does not establish current enrolment.

## Verification

```sh
python -m pytest backend
npm run build --prefix web
npm run typecheck --prefix mobile
```

The backend tests use a temporary database and test doubles for provider-bound checks. Live mail delivery, provider quota and model access, custom domains, and host-level persistence must be verified using the deployment's credentials.
