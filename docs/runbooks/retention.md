# Data retention (automatic deletion of old profiles)

**Off by default.** With the default settings every profile is kept forever, as
before. Retention is a setting you can turn on; how long profiles should be kept
is a decision that has not been made yet ([open-decisions.md](open-decisions.md), D7).

## What it does when on

A daily job deletes every profile whose reference date is more than
`RETENTION_DAYS` days in the past:

- the reference date is the profile's link deadline (the "valid until" date) if
  it has one;
- otherwise it is the day the profile was created.

Deleting a profile also deletes its gift suggestions and its grabs. The job
counts and logs numbers only (never names, ids or dates).

## Turn it on safely

1. **Preview first.** This counts what would be deleted and deletes nothing, even
   if retention is on:

   ```bash
   cd /opt/giftclaw/app
   sudo scripts/maintenance.sh --dry-run
   ```

   The answer looks like `{"ok":true,"retention":"off","matched":0,...}` while
   the setting is off.

2. Edit the settings file and set a number of days (the minimum is 7):

   ```bash
   sudo nano /opt/giftclaw/.env.production     # RETENTION_DAYS=90
   ```

   Anything that is not `0` or a whole number of 7 or more (for example `1`, or
   `ninety`) makes the app **refuse to start** and say why. That is deliberate:
   a typo must not be able to delete most of the data.

3. Apply it (restarts the app container with the images you already have):

   ```bash
   docker image ls giftclaw --format '{{.Tag}}'
   sudo scripts/deploy.sh --rollback <CURRENT_TAG>
   ```

4. Preview again. Now it shows how many profiles the first real run will delete:

   ```bash
   sudo scripts/maintenance.sh --dry-run
   ```

   Read `matched`. **The first run deletes everything that is already older than
   the limit**, including old profiles you just moved over from Supabase. If the
   number is not what you expect, lower the limit's effect by choosing more days,
   or set it back to `0`.

5. Take a backup right now, so the first purge can be undone:

   ```bash
   sudo systemctl start giftclaw-backup.service
   ```

6. Make sure the daily timer is on (it is enabled in the first-time setup):

   ```bash
   systemctl list-timers 'giftclaw-maintenance*'
   ```

The job runs at about 04:23 server time. To run it right now:

```bash
sudo systemctl start giftclaw-maintenance.service
journalctl -u giftclaw-maintenance.service -n 20 --no-pager
```

## Turn it off

Set `RETENTION_DAYS=0` (or remove the line), apply it as in step 3. Profiles
that were already deleted stay deleted; restore from a backup if needed
([restore.md](restore.md)).

## What it does not do

- **Backups keep the data.** A deleted profile is still inside every backup taken
  before it was deleted, until the bucket's lifecycle rule expires that backup
  ([backup.md](backup.md), setup step 3). If "deleted" must mean "gone
  everywhere", the backup expiry has to be at most as long as you are willing to
  wait.
- **Owners cannot delete a profile themselves.** There is no delete button yet
  (open decision D7).
- **The Gemini request is not stored by this app**, but Google's own retention
  rules apply to what was sent (open decision D5).

## How it is protected

The job is the route `/api/cron/maintenance`. It needs the `CRON_SECRET` from
the settings file (compared in constant time; an unset secret refuses
everything), and nginx also refuses `/api/cron/` from the internet. The timer
calls it on the loopback address only, and its systemd unit is allowed no
network except loopback.
