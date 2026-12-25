# Roll back to the previous version

Starts an older version of the app that is still on the server. It takes about
five seconds, builds nothing and does not touch the database.

## Steps

1. See which versions are on the server and which one is running:

   ```bash
   docker image ls ghcr.io/tanialapalelo/giftclaw --format '{{.Tag}}\t{{.CreatedSince}}' | grep -v -- '-tools'
   docker inspect -f '{{.Config.Image}}' giftclaw-prod-app-1
   ```

2. Start the version you want:

   ```bash
   cd /opt/giftclaw/app
   sudo scripts/deploy.sh --rollback <TAG>
   ```

   Expected last line: `healthy: tag <TAG> is serving`.

3. Check it from outside:

   ```bash
   scripts/verify-deploy.sh <HOSTNAME>
   ```

To go forward again, run the same command with the newer tag.

## What a rollback does not undo

- **Database changes stay.** The old code now runs against the newer database.
  This works when each release keeps working with the release before it (see
  "Release rule for database changes" in [deploy.md](deploy.md)). If a release
  broke that rule, the old code may fail on the new schema. In that case roll
  back the code **and** restore the data from before the deploy
  ([restore.md](restore.md)).
- **Settings stay.** The settings file is shared by all versions.
- **A bad release that already changed data** (for example a purge that deleted
  profiles) is fixed by restoring a backup, not by a rollback.

## Automatic rollback

`scripts/deploy.sh` rolls back by itself if the new app does not become healthy
within 90 seconds. It prints `rolled back: tag <TAG> is serving again` and still
exits with an error, so the failed release is not mistaken for a success. If a
migration fails, the old app was never stopped, so there is nothing to roll back.

## Practice it

A rollback you have never run is a guess. After the first deploy, deploy a
second time and roll back once while the site is quiet, then roll forward:

```bash
sudo scripts/deploy.sh --rollback <FIRST_TAG>
scripts/verify-deploy.sh <HOSTNAME>
sudo scripts/deploy.sh --rollback <SECOND_TAG>
```
