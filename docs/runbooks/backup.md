# Backups to Cloudflare R2

Every night a timer dumps the database and uploads the dump to a private R2
bucket. The dump is the only thing on this server that cannot be re-created.
Everything else (the settings files, the nginx site, the certificate) can be
made again from these runbooks.

How it works: `scripts/backup.sh` runs `pg_dump` inside the database container
(no database password ever appears on a command line), checks the dump can be
read back, and uploads it to `s3://<BUCKET>/giftclaw/giftclaw/<UTC-timestamp>.dump`
with the AWS command line tool, which speaks R2's S3 interface.

## One-time setup

### 1. Create a private bucket

Cloudflare dashboard, **R2 Object Storage**, **Create bucket**. Name it
`<BUCKET_NAME>` (for example `giftclaw-backups`). Leave public access **off**.

### 2. Create a token that can only reach that bucket

R2, **Manage R2 API Tokens**, **Create API token**.

- Permissions: **Object Read & Write**.
- Specify bucket: choose `<BUCKET_NAME>` only.

Copy the **Access Key ID**, the **Secret Access Key** and the account's
endpoint, which looks like `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`. The
secret is shown once.

### 3. Make old dumps expire

The script never deletes anything. In the bucket, **Settings**,
**Object lifecycle rules**, **Add rule**: delete objects after **30 days**.
Choose the retention period on purpose: a dump holds every profile that existed
that night, so deleting a profile does not remove it from older dumps until
they expire (see [retention.md](retention.md)).

### 4. Install the AWS command line tool on the server

```bash
cd "$(mktemp -d)"
curl -fsSL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o awscliv2.zip
unzip -q awscliv2.zip
sudo ./aws/install
aws --version
```

On an ARM server use `awscli-exe-linux-aarch64.zip` instead. This is AWS's
official installer; it adds `/usr/local/bin/aws`.

### 5. Write the backup settings

```bash
sudo install -d -m 700 /etc/giftclaw
sudo install -m 600 /dev/null /etc/giftclaw/backup.conf
sudo nano /etc/giftclaw/backup.conf
```

Put exactly these four lines in it, with your values, no quotes:

```text
BACKUP_BUCKET=<BUCKET_NAME>
R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
AWS_ACCESS_KEY_ID=<R2_ACCESS_KEY_ID>
AWS_SECRET_ACCESS_KEY=<R2_SECRET_ACCESS_KEY>
```

Check the permissions (owner root, mode 600):

```bash
ls -l /etc/giftclaw/backup.conf
```

### 6. Try it

A dry run first. It prints what it would do and touches nothing:

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; cd /opt/giftclaw/app && scripts/backup.sh --dry-run'
```

Then a real backup through the same systemd unit the timer will use:

```bash
sudo systemctl start giftclaw-backup.service
journalctl -u giftclaw-backup.service -n 30 --no-pager
```

Expected: `ok: giftclaw -> giftclaw/giftclaw/<timestamp>.dump` and `backup finished`.
Confirm the file is in the bucket:

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; aws s3 ls "s3://$BACKUP_BUCKET/giftclaw/giftclaw/" --endpoint-url "$R2_ENDPOINT"'
```

### 7. Turn on the nightly timer

```bash
sudo systemctl enable --now giftclaw-backup.timer
systemctl list-timers 'giftclaw-backup*'
```

It runs at about 03:17 server time, with a random delay of up to ten minutes. A
run that was missed because the server was off happens at the next start.

## Every month: prove a backup restores

A backup you have never restored is a hope. This restores the newest dump into a
scratch database, compares every table's row count with the live database, and
removes the scratch database again. The live data is only read.

```bash
sudo bash -c 'set -a; . /etc/giftclaw/backup.conf; set +a; cd /opt/giftclaw/app && scripts/restore-drill.sh --latest giftclaw'
```

Expected: a table of counts ending with `restore drill passed`. If the live data
changed since the last backup, a count may differ on purpose: run
`sudo systemctl start giftclaw-backup.service` first, then the drill.

## Checking the nightly runs

```bash
systemctl list-timers 'giftclaw-*'
journalctl -u giftclaw-backup.service --since '3 days ago' --no-pager | grep -E 'ok:|ERROR|FAILED'
systemctl --failed
```

Nothing sends you an alert when a backup fails. Look at the lines above once a
week, or add your own monitoring (for example, an uptime service that checks the
bucket for a dump newer than 36 hours).

## What a dump contains, and what it does not

- **Contains:** every profile, gift suggestion and grab: friends' names,
  interests, hobbies, dislikes, notes. Treat it as personal data. The bucket
  must stay private and the token must stay bucket-scoped.
- **Does not contain:** Redis (only short-lived rate-limit counters), the settings
  files, nginx or certificates.

## If a step fails

- `BACKUP_BUCKET is not set`: the settings file is missing or the line is
  misspelled. The systemd unit reads it, so check
  `sudo cat /etc/giftclaw/backup.conf` (do not paste its contents anywhere).
- `Unable to locate credentials` or `AccessDenied`: the token is wrong, not
  scoped to this bucket, or lacks Object Read & Write. Create a new one.
- `pg_dump failed`: the database container is not running.
  `docker ps --filter name=giftclaw-prod-db`.
- Upload works by hand but not from the timer: read the unit's log with
  `journalctl -u giftclaw-backup.service -n 50 --no-pager`.
