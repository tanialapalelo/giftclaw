# Restore from a backup

Brings the database back from a dump in R2 (or from any dump file). Use it
after data was lost or damaged, or to set up a replacement server.

The restore is built to be hard to get wrong:

1. The dump is loaded into a **new side database** next to the live one and
   checked there (it must be a readable archive with a `friends` table).
2. Only then is the app stopped and the two databases **swapped by rename**.
3. The old live database is **kept** as `giftclaw_before_restore_<timestamp>`
   until you drop it yourself, so a restore can be undone.

Without `--confirm-live` the script only prints its plan and changes nothing.

In every command below, the settings file is loaded for that one command
(`/etc/giftclaw/backup.conf` holds the R2 settings; it is never printed).

## A. Bring data back on the current server

### 1. See which dumps exist

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; aws s3 ls "s3://$BACKUP_BUCKET/giftclaw/giftclaw/" --endpoint-url "$R2_ENDPOINT"'
```

Names are UTC timestamps, newest last.

### 2. Read the plan

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; cd /opt/giftclaw/app && scripts/restore.sh --latest'
```

It downloads the newest dump, checks it, and prints `PLAN (nothing was changed)`.

To restore an older dump instead, download it to a private folder and give the
script the file:

```bash
sudo install -d -m 700 /root/giftclaw-restore
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; aws s3 cp "s3://$BACKUP_BUCKET/giftclaw/giftclaw/<TIMESTAMP>.dump" /root/giftclaw-restore/chosen.dump --endpoint-url "$R2_ENDPOINT"'
sudo bash -c 'cd /opt/giftclaw/app && scripts/restore.sh /root/giftclaw-restore/chosen.dump'
```

### 3. Do it

Add `--confirm-live` to the command you just read the plan for:

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; cd /opt/giftclaw/app && scripts/restore.sh --latest --confirm-live'
```

It restores into the side database, prints the restored row counts, stops the
app container, swaps the databases and leaves the app **stopped**. The site is
down from the moment the app stops until step 4 finishes (about a minute).

### 4. Start the app

Use a normal deploy, not a plain start. A dump older than the code lacks the
newest migrations, and deploy applies them before starting the app:

```bash
cd /opt/giftclaw/app
sudo scripts/deploy.sh "$(git rev-parse --short HEAD)"
```

### 5. Check

```bash
curl -s http://127.0.0.1:3020/api/health
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d giftclaw -Atc \
  "select 'friends', count(*) from friends union all select 'gift_suggestions', count(*) from gift_suggestions union all select 'game_results', count(*) from game_results"
scripts/verify-deploy.sh <HOSTNAME>
```

The counts should match the ones the restore printed (the migrations may remove
duplicate cached suggestions, so `gift_suggestions` can be lower).

### 6. Clean up, when you are sure

The restore printed the exact command. It looks like this:

```bash
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c 'drop database "giftclaw_before_restore_<TIMESTAMP>"'
```

That database holds personal data too. Do not leave it around for months.

### Undo a restore

If the restored data turns out to be the wrong one, and you have not dropped the
old database yet:

```bash
sudo docker stop giftclaw-prod-app-1
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'giftclaw'"
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c 'alter database "giftclaw" rename to "giftclaw_rejected"'
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c 'alter database "giftclaw_before_restore_<TIMESTAMP>" rename to "giftclaw"'
sudo docker start giftclaw-prod-app-1
```

## B. Replacement server

1. Do [first-time-setup.md](first-time-setup.md) steps 1 to 4 on the new server
   (settings, first deploy). That creates an empty database with the right
   users, which the restore needs.
2. Do [backup.md](backup.md) steps 4 and 5 so the new server can read the bucket
   (use the same bucket and a token for it).
3. Run section A, steps 2 to 5.
4. Do the nginx and timer steps of the setup (steps 5 to 7), then point DNS at
   the new server ([dns-cloudflare.md](dns-cloudflare.md), section 3).

Nothing in the settings files has to be the same as before: new random
passwords work, because the database users are created fresh.

## Look inside a backup without touching live data

```bash
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c 'create database peek owner giftclaw'
sudo docker exec -i giftclaw-prod-db-1 pg_restore -U giftclaw_admin -d peek --no-owner --no-privileges --role=giftclaw < /root/giftclaw-restore/chosen.dump
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d peek -c 'select count(*) from friends'
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d postgres -c 'drop database peek with (force)'
```

Delete the downloaded dump when you are done:

```bash
sudo rm -rf /root/giftclaw-restore
```

## If the restore stops with an error

The script removes its side database and leaves the live one untouched.
Read the line that says what failed:

- `is not a readable pg_dump archive`: the file is not a `pg_dump -Fc` dump
  (wrong file, or a truncated download). Download it again.
- `does not look like a GiftClaw database`: the dump has no `friends` table.
- `no dump found under giftclaw/giftclaw/`: the bucket or prefix is wrong.
