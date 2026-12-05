# Application Tracker: frontend

React + Vite (JavaScript) client for the Application Tracker.

## Run it

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

By default the app runs on **sample data** stored in your browser (a sample student, two co-op searches and about 55 applications), so you can use every page without the backend. Changes are saved in `localStorage`. The ↻ button at the bottom of the sidebar resets the sample data.

Sign-in is simulated in this mode: any password works. Sign in as `jordan.rivera@example.edu` to see the sample student, or with any other email to go through the new-user setup.

To use the FastAPI backend ([`../backend`](../backend)) instead:

```bash
cp .env.example .env.local
# set VITE_API_MODE=http, then restart npm run dev
```

In this mode Firebase Authentication handles sign-in. `.env.example` has the settings for the local Firebase emulator and for a real Firebase project; [`../backend/README.md`](../backend/README.md#sign-in-firebase) explains both.

The dev server forwards `/api/*` to `http://localhost:8000` (change it with `API_PROXY_TARGET`). The routes and payloads the backend needs to provide are in [API.md](API.md).

## Pages

| Route | What it does |
|---|---|
| `/` | Dashboard: totals, response / interview / offer / rejection rates, status breakdown, stage funnel, applications per week, what's coming up, recent status changes |
| `/applications` | All applications in the selected co-op search. Filter by text, status, location, platform, work arrangement, minimum pay and date applied (filters are kept in the URL). Sort any column. Change status inline, or switch to the **Board** view and drag cards between columns. Add an application for a new or saved posting. |
| `/applications/:id` | Job details, description and qualifications, skills match against your profile, interviews, events and follow-ups, offers, and a full history timeline |
| `/upcoming` | Interviews, assessments, follow-ups and offer deadlines for the next 7–60 days, with overdue items first |
| `/postings` | Every job posting in the database, ranked by how well it matches your skills. Click **Track** to start an application. |
| `/profile` | Your details, skills (with proficiency and years), co-op searches, and deleting your account |
| `/login`, `/signup`, `/reset-password` | Sign in with email and password or Google, create an account, reset a password |

Signed-out visitors are sent to `/login` and returned to the page they wanted afterwards. Sign-up is one form: email and password plus your name, school, major, degree, graduation year and what you're looking for. Firebase creates the account and emails a verification link; the profile details wait in the browser (`src/lib/pendingProfile.js`) and are saved, with a first co-op search, as soon as the email is verified. Accounts that arrive another way (Google sign-in, or verifying in a different browser) fill in the same details on one setup screen.

The co-op search picker in the sidebar scopes every page to one co-op cycle.

## Code layout

```
src/
├── api/
│   ├── client.js          # every backend call; switches between mock and http
│   └── mock/
│       ├── seed.js        # sample data, one array per MySQL table
│       └── server.js      # in-browser implementation of API.md
├── components/            # layout, charts, modals, shared UI
├── context/               # sign-in state (AuthContext), current user + co-op search, toasts
├── lib/                   # Firebase + sample-mode sign-in, constants, formatting, useApi hook
├── pages/                 # one file per route; auth/ has the sign-in screens
└── index.css              # design tokens (light + dark) and all styles
```

No UI or chart libraries: the runtime dependencies are React, React Router and the Firebase SDK (loaded only in http mode).

## Docker

`docker compose up -d --build` (repo root) builds the app with `Dockerfile` and serves it with nginx at http://localhost:8080. `nginx.conf` forwards `/api` to the backend container and the Firebase emulator's paths to the `firebase` container, which is why the Docker build uses `VITE_FIREBASE_AUTH_EMULATOR_URL=same-origin`. Firebase settings are build arguments; see the root `.env.example`.

## Scripts

| Command | |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run build` | production build into `dist/` |
| `npm run preview` | serve the production build |
| `npm run lint` | oxlint |
