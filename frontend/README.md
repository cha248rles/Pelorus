# Application Tracker: frontend

React + Vite (JavaScript) client for the Application Tracker.

## Run it

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

By default the app runs on **sample data** stored in your browser (a sample student, two co-op searches and about 55 applications), so you can use every page without the backend. Changes are saved in `localStorage`. The ↻ button at the bottom of the sidebar resets the sample data.

To use the FastAPI backend ([`../backend`](../backend)) instead:

```bash
cp .env.example .env.local
# set VITE_API_MODE=http, then restart npm run dev
```

The dev server forwards `/api/*` to `http://localhost:8000` (change it with `API_PROXY_TARGET`). The routes and payloads the backend needs to provide are in [API.md](API.md).

## Pages

| Route | What it does |
|---|---|
| `/` | Dashboard: totals, response / interview / offer / rejection rates, status breakdown, stage funnel, applications per week, what's coming up, recent status changes |
| `/applications` | All applications in the selected co-op search. Filter by text, status, location, platform, work arrangement, minimum pay and date applied (filters are kept in the URL). Sort any column. Change status inline, or switch to the **Board** view and drag cards between columns. Add an application for a new or saved posting. |
| `/applications/:id` | Job details, description and qualifications, skills match against your profile, interviews, events and follow-ups, offers, and a full history timeline |
| `/upcoming` | Interviews, assessments, follow-ups and offer deadlines for the next 7–60 days, with overdue items first |
| `/postings` | Every job posting in the database, ranked by how well it matches your skills. Click **Track** to start an application. |
| `/profile` | Your details, skills (with proficiency and years), and co-op searches |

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
├── context/               # current user + co-op search, toasts
├── lib/                   # constants (status lists), formatting, useApi hook
├── pages/                 # one file per route
└── index.css              # design tokens (light + dark) and all styles
```

No UI or chart libraries: the only runtime dependencies are React and React Router.

## Scripts

| Command | |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run build` | production build into `dist/` |
| `npm run preview` | serve the production build |
| `npm run lint` | oxlint |
