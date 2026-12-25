# First-time server setup

Sets up GiftClaw on a server that already runs other sites. It takes about an
hour. Nothing here touches DNS yet: the
site is tested directly on the server first, and DNS is switched in
[dns-cloudflare.md](dns-cloudflare.md).

You need: a server running Ubuntu 24.04 (nginx 1.24), a user with `sudo`, the
Cloudflare account that holds the domain, a Cloudflare R2 bucket for backups,
and a Google Gemini API key.

## 1. Take a baseline

Other sites share this server. Record how things look now, so you can prove
nothing else moved.

```bash
docker ps --format '{{.Names}}\t{{.Ports}}' | sort > ~/before-docker.txt
sudo nginx -T 2>/dev/null | grep -c 'server_name' > ~/before-nginx.txt
sudo ss -ltn | grep -E ':3020\s' || echo "port 3020 is free"
```

The last line must print `port 3020 is free`. If something already uses 3020,
stop and pick another port (change `APP_PORT` in step 3 and the upstream line in
step 6).

## 2. Check the tools

```bash
docker --version
docker compose version
nginx -v
free -h
```

- Docker Engine and the compose plugin must be installed. If not, install them
  from Docker's official instructions for Ubuntu: https://docs.docker.com/engine/install/ubuntu/
- The app, Postgres and Redis together are limited to about 1 GB of memory.
  Building the images on the server needs about 2 GB more; the published images
  avoid that (see [deploy.md](deploy.md)).
- The server needs outbound internet access, to download the images (or, when
  building there, packages and fonts).

## 3. Get the code and write the settings

```bash
sudo install -d -m 755 /opt/giftclaw
cd /opt/giftclaw
sudo git clone <REPOSITORY_URL> app
sudo cp app/.env.production.example .env.production
sudo chmod 600 .env.production
```

If the repository is private, give the server a read-only deploy key first
(GitHub: repository Settings, Deploy keys) and clone with the SSH address.

Fill in the generated secrets. These four commands write random values into the
file without printing them, and nothing secret ends up in your shell history:

```bash
cd /opt/giftclaw
for key in POSTGRES_PASSWORD APP_DB_PASSWORD REDIS_PASSWORD; do
  sudo sed -i "s|^$key=.*|$key=$(openssl rand -hex 24)|" .env.production
done
sudo sed -i "s|^CRON_SECRET=.*|CRON_SECRET=$(openssl rand -hex 32)|" .env.production
```

Then set the two values only you have:

```bash
sudo nano /opt/giftclaw/.env.production
```

- `NEXT_PUBLIC_APP_URL`: the public address, for example `https://giftclaw.madebytl.com`.
  It is built into the pages, so changing it later needs a new deploy.
- `GEMINI_API_KEY`: your Gemini API key.

Every other setting is explained in comments inside the file and has a safe
default. **Set `APP_DB_PASSWORD` before the first start**: the database user is
created from it once, and changing the file later does not change the user.

Check nothing was left as a placeholder:

```bash
sudo grep -n 'replace-with\|example.com' /opt/giftclaw/.env.production || echo "no placeholders left"
```

## 4. First deploy

```bash
cd /opt/giftclaw/app
sudo scripts/deploy.sh --dry-run --pull "$(git rev-parse HEAD)"
sudo scripts/deploy.sh --pull "$(git rev-parse HEAD)"
```

This downloads the images CI published, so first do steps 1 and 2 of the
[one-time setup](deploy.md#one-time-setup-for-published-images). To build on the
server instead, leave out `--pull`.

The dry run prints the plan and runs nothing. The real run downloads the images,
starts Postgres and Redis, applies the database migrations, starts the app and
waits until it reports healthy. Building on the server takes several minutes.

Check it, on the server itself:

```bash
curl -s http://127.0.0.1:3020/api/health
```

Expected: `{"status":"ok","db":true,"redis":true}`.

Check that the app is reachable from the loopback address only:

```bash
sudo ss -ltnp | grep 3020
```

The listening address must be `127.0.0.1:3020`, never `0.0.0.0:3020`. Postgres
and Redis must not appear at all:

```bash
sudo ss -ltn | grep -E ':(5432|6379)\s' || echo "database and redis are not published"
```

(If the server already runs its own Postgres on 5432, that line belongs to it.
The GiftClaw database is not published.)

## 5. Cloudflare Origin Certificate

Follow section 1 of [dns-cloudflare.md](dns-cloudflare.md) to create the
certificate and put the two files in `/etc/nginx/ssl/giftclaw/`, then return
here.

## 6. nginx

```bash
cd /opt/giftclaw/app
sudo install -d -m 755 /etc/nginx/snippets
scripts/cloudflare-realip.sh | sudo tee /etc/nginx/snippets/cloudflare-realip.conf >/dev/null
sudo cp deploy/nginx/giftclaw.conf.example /etc/nginx/sites-available/giftclaw.conf
sudo nano /etc/nginx/sites-available/giftclaw.conf
```

In the editor, change the two `server_name` lines if your hostname is not
`giftclaw.madebytl.com`. Then enable it and test:

```bash
sudo ln -s /etc/nginx/sites-available/giftclaw.conf /etc/nginx/sites-enabled/giftclaw.conf
sudo nginx -t
```

`nginx -t` must end with `syntax is ok` and `test is successful`. Only then:

```bash
sudo systemctl reload nginx
```

The script that writes `cloudflare-realip.conf` downloads Cloudflare's current
address lists. It prints nothing and fails if the lists look wrong, so a bad
download never reaches nginx. Run the same two commands now and then (every few
months) and reload nginx if the file changed.

## 7. Timers: backups and housekeeping

```bash
cd /opt/giftclaw/app
sudo cp deploy/systemd/giftclaw-*.service deploy/systemd/giftclaw-*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now giftclaw-maintenance.timer
```

Run the housekeeping job once by hand and read the result:

```bash
sudo systemctl start giftclaw-maintenance.service
journalctl -u giftclaw-maintenance.service -n 20 --no-pager
```

Expected: a line with `"ok":true`. Retention is off by default, so it reports
that nothing was purged ([retention.md](retention.md)).

Backups need their own settings first. Do [backup.md](backup.md) now, then come
back. It ends by enabling `giftclaw-backup.timer`.

## 8. Test the site directly, before DNS

```bash
cd /opt/giftclaw/app
scripts/verify-deploy.sh giftclaw.madebytl.com --direct
```

`--direct` connects to this server for that hostname and accepts the Cloudflare
certificate (which only Cloudflare trusts). Every line must say `PASS`.

## 9. Switch DNS

Follow sections 2 to 4 of [dns-cloudflare.md](dns-cloudflare.md). If you are
moving existing data, do [migrate-from-supabase.md](migrate-from-supabase.md)
**before** the DNS switch.

## 10. Prove nothing else changed

```bash
docker ps --format '{{.Names}}\t{{.Ports}}' | sort > ~/after-docker.txt
diff ~/before-docker.txt ~/after-docker.txt
```

The only new lines must be the three `giftclaw-prod-*` containers. Every other
line must be identical.

```bash
sudo nginx -T 2>/dev/null | grep -c 'server_name'
cat ~/before-nginx.txt
```

The first number is the second plus the two `server_name` lines you added.

## Done when

- `verify-deploy.sh <HOSTNAME>` (through public DNS) shows only `PASS`.
- `systemctl list-timers 'giftclaw-*'` shows both timers with a next run time.
- A manual `sudo systemctl start giftclaw-backup.service` succeeded and a file
  appeared in the R2 bucket ([backup.md](backup.md)).
- You have read [open-decisions.md](open-decisions.md) and [security.md](security.md).
