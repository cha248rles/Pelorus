# Co-op Tracker Database

MySQL 8.0 in Docker, pre-loaded with the `tracker` schema.

## Start
```bash
docker compose up -d
```
On the first start, every `.sql` file in `init/` runs in alphabetical order (`01-schema.sql`, then e.g. `02-data.sql`).

## Connect
| Setting  | Value             |
|----------|-------------------|
| Host     | 127.0.0.1         |
| Port     | 3307              |
| Database | tracker           |
| User     | tracker           |
| Password | trackerpassword   |

(Root password: `rootpassword`.) To change any of these, copy `.env.example` to `.env` and edit it.

Shell into MySQL:
```bash
docker exec -it coop-tracker-db mysql -utracker -ptrackerpassword tracker
```

## Stop / reset
```bash
docker compose down        # stop, keep data
docker compose down -v     # stop and DELETE data (re-runs init/ scripts next start)
```
Init scripts only run when the data volume is empty, so after changing anything in `init/`, run `docker compose down -v && docker compose up -d`.
