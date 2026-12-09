# AURA Student Companion

AURA is a student workspace for planning coursework, running focus sessions, tracking habits, and reviewing study activity. On first visit, a student enters their own name and starts with an empty planner, habit list, and study history. On Vercel Hobby, a connected Neon Free database enables username accounts and automatic cross-device sync. Students can also keep a workspace on one device. Settings includes backup and restore for moving work between browsers.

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

Open http://localhost:3000. The personal workspace, local study guide, and 3D focus studio work immediately. To run the web frontend separately, use `npm run dev --prefix web`. Set `VITE_API_URL` to the backend origin and allow the frontend origin in `CORS_ORIGINS` for account features.

## What works

- **Overview** puts open tasks, daily habits, the study conversation, and the focus timer on one page. Insights contains activity charts and study totals. Search pages, courses, tasks, and habits with the search button or Ctrl/Cmd + K.
- **Academic planner** supports creating, editing, completing, filtering, and deleting academic tasks and managing courses. Select a calendar date to see its deadlines. Deleting a course moves its tasks to Personal.
- **Focus studio** includes configurable sessions, task selection, pause and resume, a volume slider, six ambient loops, six classical piano pieces, and session history. The selected sound and volume are remembered on the device. [Audio credits](web/public/sounds/credits.txt) A timer uses wall-clock time and survives a reload. Save the session when it finishes, or end it early to record elapsed time. Drag the planet to adjust its rings and spin. Arrow keys rotate it, and Home resets the view. A rendered poster appears on devices without WebGL.
- **Habits and check-ins** support daily completion, seven-day history, energy ratings, and optional reflections. Students can edit or delete their records.
- **Insights** uses saved sessions and task records to calculate weekly study time and course completion. Click a bar to inspect a day.
- **Ask AURA** opens a conversation with a language model from the welcome screen or overview. Guests and signed-in students can ask general questions, brainstorm, get coding help, or practice coursework. The built-in model streams its reply and uses recent turns for follow-ups. When another reply is in progress, the chat shows the queue status. In supported browsers, **Speak** sends a spoken question and reads the reply aloud. With a draft open, the microphone adds words to the draft for review. Students choose whether to include open tasks and can manage study preferences in Settings.

## Publish cloud accounts and sync for $0

1. Use a personal Vercel Hobby project linked to this repository with **Root Directory** set to **web** and framework **Vite**.
2. In Vercel Storage, create a **Neon Postgres Free** database. Connect it to the AURA project for **Production**, using the default variable names. The integration adds server-side `DATABASE_URL`. Keep that credential in Vercel.
3. Deploy the latest `main`. If you connected the database after a deployment, redeploy without the existing build cache. The first API request initializes the tables and a random signing secret in the database.
4. Open the production URL and choose **Create cloud account**. Choose a username and password and save the one-time recovery key. Sign in on a second device to see the same workspace. Changes save to the database after each edit. Open sessions refresh on focus, on reconnect, and every 30 seconds while visible.

The web project includes one Vercel Python function for accounts and sync. It uses the same FastAPI code and validation as the local and Render deployments. The hosted function accepts PostgreSQL storage and never falls back to ephemeral SQLite. Without a connected database, it reports cloud accounts as unavailable and the site offers on-device saving. The Hobby and Neon Free plans have usage limits; use a free personal project for this setup. Password recovery for username accounts uses a rotating recovery key and requires no email delivery. Gemini tutoring remains optional.

## Accounts and services

Copy `.env.example` to `.env` for local configuration. Generate an independent session secret using `python -c "import secrets; print(secrets.token_urlsafe(48))"` and set `AURA_SESSION_SECRET`. Start the backend with `uvicorn backend.main:app --port 3000 --env-file .env`.

Configure SMTP to send verification and password reset emails. Set `SMTP_HOST`, `SMTP_FROM`, and `SMTP_PORT` (587 uses STARTTLS and 465 uses implicit TLS). For authenticated SMTP, also set `SMTP_USER` and `SMTP_PASSWORD`. Use a sender address authorized by the provider. Local developers can explicitly set `AURA_DEV_MODE=true` with no SMTP host to read one-time codes in the local server terminal. Keep that value false on hosted services.

The free tutor runs Qwen3-1.7B (Apache 2.0) with llama.cpp inside the Python service. A new instance fetches and verifies the model weights from Hugging Face. Students do not download a model. Vercel loads the 867 MB model in server memory and can use the compact 0.6B model if the larger model cannot load. Allow time for the first reply. Requests use the hosting plan’s CPU allowance. The tutor has no usage-based AI API key or paid fallback. The Python dependency requires a C++ compiler during installation on platforms without a prebuilt wheel. [Model and license](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF)

For deployments that explicitly enable it, Gemini uses a server-side `GEMINI_API_KEY` and configurable `GEMINI_MODEL`. Select a model available to your Google account. Student-controlled preferences are implemented in AURA. ChatSorter remains a future integration.

## Deploy when ready

### Render full-stack

Import the repository as a Render Blueprint and review `render.yaml`. The blueprint uses a **paid Starter service with a persistent disk**. The FastAPI service serves the built web app, API, and SQLite storage on the same origin. Render provisions the session secret. Add your SMTP settings and Gemini key to the service environment to enable signup, recovery, and tutoring. Choose and test your own backup and restore process before inviting students. An existing PostgreSQL database can also be used by setting `DATABASE_URL` and omitting the SQLite disk.

### Vercel frontend

Set the Vercel project root directory to `web` and select the Vite framework. The build uses `npm run build` and publishes `dist`. Leaving `VITE_API_URL` empty uses the same-origin API on Vercel. Students can create and use it without configuring any external service. To use the built-in cloud account service, connect a free Neon database as described above. To use a separate FastAPI host instead, set `VITE_API_URL` to its HTTPS origin and set `CORS_ORIGINS` on that host to the exact frontend origin. Rebuild the frontend after changing its variables. Passwords, SMTP credentials, and Gemini keys belong only on the backend.

### Expo client

The `mobile` project opens the same responsive workspace in the native WebView. From that directory, run `npm ci`, set `EXPO_PUBLIC_WORKSPACE_URL` to the HTTPS address of the built app, and run `npm start`. A phone needs a reachable address. The Expo web entry opens the web app directly. The optional native wrapper targets the uploaded project's Expo SDK 53. A store release will require native signing and device testing.

## Data and privacy

Device workspaces live in local browser storage. Clearing site data removes that browser’s records. Students can download a JSON backup and restore it in Settings. On first setup, returning visitors with earlier saved browser data can choose to carry it over, including existing entries. Only use backups on a trusted device because they can contain private reflections. Account workspaces are scoped to a student ID on the backend. The web login token stays in session storage and expires after 12 hours. Password resets invalidate old sessions. Account writes use a revision number to detect conflicting edits. Active timers are device-local and per workspace.

The default tutor processes messages, recent conversation turns, enabled preferences, and selected tasks on the AURA server. Only public model weights come from Hugging Face. When Gemini is enabled for a signed-in account, the chat identifies Google Gemini as the processor. Reflections are excluded. The conversation stays in browser memory until cleared or reloaded. AURA does not write chat text to its database or application logs. If a student enables dictation, their browser handles microphone permission and transcription through its speech service. SMTP sends email addresses and short-lived codes to the configured mail provider. Passwords use Argon2. Domain filtering checks an email address but does not establish current enrolment.

The welcome page uses a library photograph from Unsplash. [Original photograph](https://images.unsplash.com/photo-1507842217343-583bb7270b66)

## Verification

```sh
python -m pytest backend
npm run build --prefix web
npm run typecheck --prefix mobile
```

The backend tests use a temporary database and test doubles for provider-bound checks. Live mail delivery, provider quota and model access, custom domains, and host-level persistence must be verified using the deployment's credentials.
