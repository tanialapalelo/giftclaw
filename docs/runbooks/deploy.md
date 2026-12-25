# Deploy a new version

One command downloads the new version, updates the database, starts the new app
and checks it is healthy. If the new app does not become healthy, the previous
version is put back automatically. Visitors may see a few seconds of errors
while the app container restarts; there is no downtime-free switch.

## Normal deploy

Merge to `main` and wait until every check on that commit is green. The last
one, "Publish images", uploads the finished images to the GitHub container
registry, so the server only has to download them:

```bash
cd /opt/giftclaw/app
sudo git pull --ff-only
sudo scripts/deploy.sh --dry-run --pull "$(git rev-parse HEAD)"
sudo scripts/deploy.sh --pull "$(git rev-parse HEAD)"
```

The tag is the full git commit. Old tags stay on the server, which is what makes
[rollback](rollback.md) one command. There is no `latest` tag on purpose: a tag
always names one exact version. The first time, do
[the one-time setup](#one-time-setup-for-published-images) below.

The dry run prints the plan and runs nothing. The real run does, in order:

1. Checks the settings file and the compose file. Nothing is touched yet.
2. Downloads the images (or builds them, without `--pull`).
3. Makes sure Postgres and Redis are up.
4. Runs the database migrations as a one-shot job.
5. Starts the new app container and waits for `/api/health`.
6. If the app never becomes healthy within 90 seconds, starts the previous tag again.

A good run ends with lines like:

```text
healthy: tag a1b2c3d is serving
to roll back: scripts/deploy.sh --rollback 9f8e7d6
```

Then check from outside:

```bash
scripts/verify-deploy.sh <HOSTNAME>
```

## If it fails

- **"the migration failed. The running app was not touched."** The old version
  is still serving. Read the migration output above that line, fix the
  migration in git, and deploy again. Nothing needs undoing.
- **"could not download the images".** The old version is still serving. CI is
  still running or failed for that commit, `IMAGE_REPO` is missing from the
  settings file, or the server may not read a private package (see the one-time
  setup below).
- **The build fails** (only when building on the server). The old version is still serving. Read the build output.
  Out of memory during the build (`Killed`, exit code 137) means the server
  needs more free memory or swap for the build.
- **"ERROR: /api/health did not answer within 90 seconds for tag ...".** The
  new app started but never became healthy. The script prints the app's last log
  lines, then puts the previous tag back by itself
  (`putting the previous tag back: ...`, then
  `rolled back: tag ... is serving again`). It still exits with an error, so you
  know the release failed even though the site is fine. Look at why:

  ```bash
  docker logs --tail 100 giftclaw-prod-app-1
  ```

  That log shows the previous version once it is back. To keep a failed release
  running so you can inspect it, deploy with `--no-auto-rollback`.

## Changing a setting without rebuilding

Settings that are read when the app starts (for example `GEMINI_API_KEY`,
`RATE_LIMIT_GEMINI_GLOBAL_PER_HOUR`, `RETENTION_DAYS`, `LOG_LEVEL`,
`SENTRY_DSN`) only need a restart of the app container with the images you
already have:

```bash
sudo nano /opt/giftclaw/.env.production
docker inspect -f '{{.Config.Image}}' giftclaw-prod-app-1   # the tag is the part after the last colon
sudo scripts/deploy.sh --rollback <CURRENT_TAG>   # "rollback" here just means: start this tag with the new settings
```

Settings that are built into the pages (`NEXT_PUBLIC_APP_URL`,
`NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_VERCEL_ANALYTICS`, `CSP_REPORT_ONLY`)
need a new build: change the repository's Actions variable and publish a new
commit, or change the settings file and build on the server (both below).

Changing `POSTGRES_PASSWORD` or `APP_DB_PASSWORD` in the file does **not**
change the database users, which were created on first start. Change the
password inside Postgres as well (and restart the app), or leave them alone.

## One-time setup for published images

1. Tell the server where the images are. Add this line to the settings file:

   ```text
   IMAGE_REPO=ghcr.io/tanialapalelo/giftclaw
   ```

2. Let the server download them. If GitHub created the package as private, either
   make it public (your GitHub profile, Packages, `giftclaw`, Package settings,
   Change visibility), which is fine because the images hold no secrets and the
   code is public already. Or keep it private and log in once with a personal
   access token that has only the `read:packages` permission:

   ```bash
   sudo docker login ghcr.io -u <GITHUB_USER>
   ```

3. **Only if GiftClaw already runs on this server** from images built there: give
   the running version its new name. Without this the first deploy has nothing to
   roll back to.

   ```bash
   old="$(sudo docker inspect -f '{{.Config.Image}}' giftclaw-prod-app-1)"
   sudo docker tag "$old" "ghcr.io/tanialapalelo/giftclaw:${old##*:}"
   ```

The images are built for x86-64 servers. `NEXT_PUBLIC_APP_URL` and
`NEXT_PUBLIC_SENTRY_DSN` are built in by CI, so for published images they come
from the repository's Actions variables, not from the settings file. Without a
variable the address is `https://giftclaw.madebytl.com`.

## Building on the server instead

Works without the registry, for example when GitHub is down. It needs about 2 GB
of free memory:

```bash
sudo scripts/deploy.sh "$(git rev-parse HEAD)"
```

## Keeping the disk tidy

Each deploy leaves the previous images on the server on purpose. List them and
remove old ones, always keeping the one that is running and the last one or two
before it:

```bash
docker image ls ghcr.io/tanialapalelo/giftclaw
sudo docker image rm ghcr.io/tanialapalelo/giftclaw:<OLD_TAG> ghcr.io/tanialapalelo/giftclaw:<OLD_TAG>-tools
sudo docker builder prune --filter until=168h
```

Do not run `docker system prune --volumes`. It can remove other projects'
unused volumes on this shared server.

## Release rule for database changes

A rollback starts the old code against the new database, because migrations only
move forward. So a release must keep working for the release before it: add
columns and tables in one release, and remove or rename things in a later one.
