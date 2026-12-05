# Browser tests (Playwright)

End-to-end tests that drive the real app in Chromium: React → nginx → FastAPI →
MySQL, with sign-in through the Firebase Auth emulator.

| File | Covers |
|---|---|
| `tests/auth.spec.js` | Sign-up form, email verification, the API refusing unverified and forged tokens, privacy between users, sign-in, password reset, account deletion |
| `tests/google.spec.js` | Google sign-in through the emulator's account picker, then the profile screen |
| `tests/app.spec.js` | A new user tracking postings, changing status (table and board), interviews, follow-ups, offers, Upcoming, Dashboard, Profile, a second co-op search, deleting an application |

Each test signs up its own account with a unique `@e2e.example.com` email and
deletes it at the end, so runs leave nothing behind. They only track existing
job postings, which are shared and never deleted.

## Run

Start the stack first: `docker compose up -d --build` from the repo root.

```bash
# In Docker (nothing to install):
docker compose --profile test run --rm e2e

# On your machine (needs Node):
cd e2e
npm ci
npx playwright install chromium     # or skip this and use PW_CHANNEL=chrome for your installed Chrome
npx playwright test                 # against http://localhost:8080
npx playwright show-report          # HTML report, with a trace for any failure
```

`BASE_URL` points the tests elsewhere, e.g. `BASE_URL=http://localhost:5173` for
the Vite dev server (with `VITE_API_MODE=http` and the emulator settings in
`frontend/.env.local`).

The tests need the emulator: they read verification and password-reset links
from its REST API instead of an inbox.
