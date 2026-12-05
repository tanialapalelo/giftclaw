# GiftClaw runbooks

Step-by-step guides for running GiftClaw on its own server. Every command can be
copied and pasted. Anything in `<ANGLE_BRACKETS>` is a value you fill in.

## Which one do I need

| I want to...                                              | Read                                                 |
| --------------------------------------------------------- | ---------------------------------------------------- |
| Set up the server for the first time                      | [first-time-setup.md](first-time-setup.md)           |
| Put the site behind Cloudflare and point the domain at it | [dns-cloudflare.md](dns-cloudflare.md)               |
| Move the existing data over from Supabase                 | [migrate-from-supabase.md](migrate-from-supabase.md) |
| Ship a new version                                        | [deploy.md](deploy.md)                               |
| Go back to the previous version                           | [rollback.md](rollback.md)                           |
| Set up or check the nightly backups                       | [backup.md](backup.md)                               |
| Bring data back from a backup                             | [restore.md](restore.md)                             |
| Delete old profiles automatically                         | [retention.md](retention.md)                         |
| See what is still undecided                               | [open-decisions.md](open-decisions.md)               |
| Know what is not covered (residual risks)                 | [security.md](security.md)                           |

## Launch day, in order

1. [first-time-setup.md](first-time-setup.md): the server, the app, nginx, the timers.
2. [migrate-from-supabase.md](migrate-from-supabase.md): rehearse, then do the real copy.
3. [dns-cloudflare.md](dns-cloudflare.md): test on the server directly, then switch DNS.
4. Run `scripts/verify-deploy.sh <HOSTNAME>` from the server and read every line.

## How the pieces fit

```text
visitor --> Cloudflare (proxied, TLS) --> nginx on the server (TLS, limits, headers)
                                              |
                                              v  127.0.0.1:3020 only
                                          the app container
                                              |  private Docker network, no internet
                                  +-----------+-----------+
                                  v                       v
                           Postgres container       Redis container
                           (data in a volume)       (rate limits only)
```

Only nginx is reachable from the internet. The app listens on the loopback
address, and Postgres and Redis are not published on the host at all.

## Where things live on the server

| What                                           | Where                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| The code (a git checkout)                      | `/opt/giftclaw/app`                                                     |
| The app's settings, with secrets (mode 0600)   | `/opt/giftclaw/.env.production`                                         |
| Backup settings, with the R2 token (mode 0600) | `/etc/giftclaw/backup.conf`                                             |
| nginx site                                     | `/etc/nginx/sites-available/giftclaw.conf`, linked from `sites-enabled` |
| Cloudflare Origin Certificate and key          | `/etc/nginx/ssl/giftclaw/`                                              |
| Cloudflare address list for nginx              | `/etc/nginx/snippets/cloudflare-realip.conf`                            |
| Timers                                         | `/etc/systemd/system/giftclaw-*.timer` and `.service`                   |
| Database files                                 | the Docker volume `giftclaw-prod_pgdata`                                |

The Docker project is named `giftclaw-prod`, so its containers are
`giftclaw-prod-app-1`, `giftclaw-prod-db-1` and `giftclaw-prod-redis-1`.

## Rules of thumb

- Run commands as a user that can use `sudo`. Scripts that talk to Docker are run
  with `sudo` below.
- Never run `docker compose down -v` on this project. The `-v` deletes the
  database volume. The scripts here never do it.
- Secrets live only in the two settings files above. They are not in git, in the
  Docker images, or in these documents.
- This server hosts other sites. Everything here is named `giftclaw` and uses
  only port 3020. If a step ever asks to change something shared (the default
  nginx site, a zone-wide Cloudflare setting, another project's containers),
  stop and check first.
