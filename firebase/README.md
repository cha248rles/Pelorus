# Firebase Auth emulator (Docker)

`docker compose up` runs this as the `firebase` service: a local stand-in for
Firebase Authentication, so sign-in works without a Firebase project.

- Project id `demo-application-tracker` (the `demo-` prefix keeps it offline).
- Accounts persist in the `firebase-data` volume. `docker compose down -v` wipes them.
- No emails are sent. Verification and password-reset links are in
  `docker compose logs firebase`, and the emulator UI at http://localhost:4000/auth
  lists every account (you can mark an email as verified there).

The repo root's `firebase.json` is the same setup for running the emulator
directly on your machine (`npx firebase-tools emulators:start`), bound to 127.0.0.1.
