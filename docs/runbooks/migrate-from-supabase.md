# Move the data from Supabase to the new database

Copies the three tables (`friends`, `gift_suggestions`, `game_results`) from the
old Supabase database into the new private Postgres on this server. You can
repeat it as often as you like: do a rehearsal first, then the real copy on the
day you switch.

Everything below was rehearsed against a test database holding deliberately
messy old data (duplicate grab numbers, two cached suggestion sets for one
friend, a friend with more grabs than the current limit). The numbers and
messages in this page come from that run.

## Before you start

- The new stack is running ([first-time-setup.md](first-time-setup.md) step 4).
- You have the Supabase **direct connection string** for the database:
  Supabase dashboard, your project, **Connect**, **Direct connection**
  (port **5432**). Do not use the **Transaction pooler** (port 6543): `pg_dump`
  does not work through it.
  If the direct host does not resolve from this server (direct connections can
  be IPv6 only), use the **Session pooler** string instead; it also works for
  `pg_dump`. The Connect page says which strings are IPv4 compatible.
- The connection string contains the database password. The scripts accept it
  in a hidden prompt (nothing typed is shown or kept in your shell history) and
  pass it to the dump tool as an environment variable, never as a command-line
  argument. Do not put it in a file, a chat or a ticket.
- Disk space: the dump is small (a few megabytes for thousands of profiles).

## Rehearsal (safe to repeat, changes nothing on Supabase)

### 1. Look at the source

```bash
cd /opt/giftclaw/app
sudo scripts/export-supabase.sh preflight
```

It asks for the connection string (hidden), connects, and prints:

- the server version,
- the row count of each table,
- the migrations Supabase has already applied.

It writes nothing. Read the version: the tools here are PostgreSQL 17, and the
new database is PostgreSQL 17. **If the source says 18 or higher, stop.** The
new database image must be raised first (the `postgres:` line in
`compose.prod.yml` and the `PG_TOOLS_IMAGE` setting), because a dump from a
newer Postgres does not load into an older one.

### 2. Dump

```bash
sudo scripts/export-supabase.sh dump
```

Writes `migration/supabase-<timestamp>.dump` (private, mode 0600, in a mode 0700
folder) and `migration/supabase-<timestamp>.dump.counts`, which holds the row
counts at the moment of the dump. Only the `public` schema is exported, without
owners or grants. Supabase's own schemas (auth, storage and so on) are left
behind on purpose.

### 3. Load it into the new database

First read the plan (changes nothing):

```bash
sudo scripts/restore.sh migration/supabase-<TIMESTAMP>.dump
```

**Loading replaces the whole new database.** That is fine before launch, when
the new database holds only test data. Once the new site holds real data you
want to keep, do not run this. The previous database is kept as
`giftclaw_before_restore_<timestamp>` until you drop it, so even then it can be
undone ([restore.md](restore.md), "Undo a restore").

Then do it:

```bash
sudo scripts/restore.sh migration/supabase-<TIMESTAMP>.dump --confirm-live
```

### 4. Apply the migrations the old database lacks

```bash
sudo scripts/deploy.sh "$(git rev-parse --short HEAD)"
```

The deploy runs `prisma migrate deploy`, which applies only the migrations that
Supabase had not yet recorded. For the two newest ones, here is what happens to
old data (this is the tested behavior):

- Duplicate grab numbers for a friend (two browser tabs both saving "grab 1")
  are renumbered 1, 2, 3 in the order they were made. Nothing is deleted.
- If a friend has two or more cached gift suggestion sets, only the newest is
  kept. The older ones are cache, not user data.
- A friend with more than 3 grabs (from before the limit existed) keeps every
  grab. The "1 to 3" check is added but left unvalidated for those rows, so the
  deploy still succeeds. The app is not affected: the check applies to new
  rows. To tidy up later, see "Friends with more than 3 grabs" below.

### 5. Check the numbers

```bash
cat migration/supabase-<TIMESTAMP>.dump.counts
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d giftclaw -Atc \
  "select 'friends', count(*) from friends union all select 'gift_suggestions', count(*) from gift_suggestions union all select 'game_results', count(*) from game_results"
```

`friends` and `game_results` must match the `.counts` file. `gift_suggestions`
may be lower if the old data had duplicate cached sets (step 4).

### 6. Click through

Run `scripts/verify-deploy.sh <HOSTNAME> --direct`, then open a real, old profile
link in the browser (through DNS once switched, or by temporarily pointing a
`hosts` entry at the server) and check the owner page and the play page both
work.

## The real copy (cutover)

Do the rehearsal first. Then, on the day:

1. **Stop new writes on the old site.** The simplest way is to take the old
   deployment offline, or tell the few people using it. For a strict freeze, run
   this in the Supabase SQL editor:

   ```sql
   alter database postgres set default_transaction_read_only = on;
   ```

   It applies to **new** connections only; connections already open (for
   example pooled ones) can still write until they reconnect, so combine it with
   taking the old site offline.

2. Run steps 2 to 5 above (dump, load, deploy, check).
3. Switch DNS ([dns-cloudflare.md](dns-cloudflare.md), section 3).
4. Watch the logs for a few minutes: `docker logs -f --tail 50 giftclaw-prod-app-1`.

### If you need to go back

Point the DNS record back at the old hosting and, if you froze writes, turn them
back on:

```sql
alter database postgres set default_transaction_read_only = off;
```

Profiles created on the new site after the switch are **not** in Supabase. If
you go back after people used the new site, export what you need from the new
database first.

## Afterwards

When the new site has run well for a while:

1. Delete the dump files, they hold personal data:

   ```bash
   sudo rm -rf /opt/giftclaw/app/migration
   ```

2. Drop the kept copy of the pre-load database (the restore printed the exact
   command; see [restore.md](restore.md), step 6).
3. Reset the Supabase database password (Supabase dashboard, Project Settings,
   Database), because the old one passed through a terminal.
4. Only when you are sure you will not go back: pause and then delete the
   Supabase project, the Vercel project and the Upstash database, in their own
   consoles. Nothing in this repository does that for you.

## Friends with more than 3 grabs

Find them:

```bash
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d giftclaw -c \
  "select friend_id, count(*) from game_results group by 1 having count(*) > 3"
```

If you decide the extra grabs can go, delete them and then switch the check on
for all rows:

```bash
sudo docker exec giftclaw-prod-db-1 psql -U giftclaw_admin -d giftclaw -c \
  "delete from game_results where grab_index > 3; alter table game_results validate constraint game_results_grab_index_range"
```

This is optional. Leaving it as is has no effect on the app.

## If something fails

- `could not connect`: the string is wrong, uses the transaction pooler, or this
  server cannot reach it (see the IPv6 note above).
- `pg_dump: error: aborting because of server version mismatch`: the source is
  newer than the tools. See the version note in step 1.
- The load stops with an error: the script removes its side database and leaves
  the live one alone. The message names what failed. See [restore.md](restore.md).
