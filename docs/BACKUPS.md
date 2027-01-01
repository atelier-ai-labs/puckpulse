# Backups

Every night, as the last thing the nightly job does, `backend/backup_database.py` copies the whole database (about 8 MB)
to private Azure storage, so the data isn't only at Neon.

- **Where:** storage account `puckpulsebackups`, container `database`. `daily/` is kept 30 days, `monthly/` a year, and a
  deleted or overwritten file can be recovered for another 30 days.
- **Who can get in:** the nightly job (write) and the owner (read), each by their own Azure identity. There are no keys.
  The files hold push subscriptions and feedback, so they stay private.
- **If it fails:** the nightly healthcheck sends its failure alert. The rest of the night's work isn't repeated.
- **Turning it on:** `backend/scripts/setup_backups.sh`, once. Until then the step only logs that it isn't set up.
- **Turning it off:** `az containerapp job update -n nhl-standings-ingest -g nhl-dashboard-rg --remove-env-vars BACKUP_CONTAINER_URL`

## Check that a backup works

From `backend/`. It loads the backup into a throwaway Postgres on this computer and never touches the real database:

    .venv/bin/python scripts/check_backup.py --latest

Do this after the first night, and now and then. A backup nobody has restored is only a hope.

## Make one by hand

Before something risky, like a migration. Needs `DATABASE_URL` in `backend/.env`:

    .venv/bin/python backup_database.py --to ~/.local/share/puckpulse-backups

## Bring the site back from a backup

Into a **new, empty** database, never over the old one:

1. Make a Postgres 18 database (a new Neon project, or anywhere else).
2. Create the API's own login there first, or its permissions can't be restored:
   `CREATE ROLE nhl_api_readonly LOGIN PASSWORD '...'` with a new password.
3. Download the backup:
   `az storage blob download --auth-mode login --account-name puckpulsebackups -c database -n daily/puckpulse-DATE.dump -f puckpulse.dump`
4. Restore it, with the new database's direct address (not the `-pooler` one):
   `pg_restore --no-owner -d "$NEW_DATABASE_URL" puckpulse.dump`.
   Errors about `neondb_owner`, `neon_superuser` or `cloud_admin` only concern Neon's own roles. Anything else needs a look.
5. Point the secrets at it: `api-database-url` on the API, `database-url` on the nightly job, and `DATABASE_URL` on the
   live notifier function. Restart the API.
6. Check `/health`, then make a pick.
