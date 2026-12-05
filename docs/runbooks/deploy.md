# Deploy a new version

One command builds the new version, updates the database, starts the new app
and checks it is healthy. If the new app does not become healthy, the previous
version is put back automatically. Visitors may see a few seconds of errors
while the app container restarts; there is no downtime-free switch.

## Normal deploy

```bash
cd /opt/giftclaw/app
sudo git pull --ff-only
sudo scripts/deploy.sh --dry-run "$(git rev-parse --short HEAD)"
sudo scripts/deploy.sh "$(git rev-parse --short HEAD)"
```

The tag (here the short git commit) names this version's images. Old tags stay
on the server, which is what makes [rollback](rollback.md) one command.

The dry run prints the plan and runs nothing. The real run does, in order:

1. Checks the settings file and the compose file. Nothing is touched yet.
2. Builds the images.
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
- **The build fails.** The old version is still serving. Read the build output.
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
docker image ls giftclaw --format '{{.Tag}}'      # find the tag that is running
sudo scripts/deploy.sh --rollback <CURRENT_TAG>   # "rollback" here just means: start this tag with the new settings
```

Settings that are built into the pages (`NEXT_PUBLIC_APP_URL`,
`NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_VERCEL_ANALYTICS`, `CSP_REPORT_ONLY`)
need a normal deploy with a new tag, because the build has to run again.

Changing `POSTGRES_PASSWORD` or `APP_DB_PASSWORD` in the file does **not**
change the database users, which were created on first start. Change the
password inside Postgres as well (and restart the app), or leave them alone.

## Images built elsewhere

By default the server builds its own images. If the server is too small to
build, or you build in CI, publish the images to a registry, set `IMAGE_REPO` in
the settings file to the registry path, run `docker login` on the server once,
and deploy with:

```bash
sudo scripts/deploy.sh --pull <TAG>
```

`--pull` downloads `<IMAGE_REPO>:<TAG>` and `<IMAGE_REPO>:<TAG>-tools` and
skips the build. Nothing in the repository publishes images for you.

## Keeping the disk tidy

Each deploy leaves the previous images on the server on purpose. List them and
remove old ones, always keeping the one that is running and the last one or two
before it:

```bash
docker image ls giftclaw
sudo docker image rm giftclaw:<OLD_TAG> giftclaw:<OLD_TAG>-tools
sudo docker builder prune --filter until=168h
```

Do not run `docker system prune --volumes`. It can remove other projects'
unused volumes on this shared server.

## Release rule for database changes

A rollback starts the old code against the new database, because migrations only
move forward. So a release must keep working for the release before it: add
columns and tables in one release, and remove or rename things in a later one.
