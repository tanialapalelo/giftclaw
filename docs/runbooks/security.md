# Security: what is in place, and what is not covered

An honest list. "In place" means it was tested for this release. "Not covered"
means a risk you are accepting until someone decides otherwise.

## In place

**Secrets.** Every secret comes from the settings file at runtime. None is in
the repository, in a Docker image, or in these documents. The app refuses to
start in production if a required setting is missing or too weak (for example a
`CRON_SECRET` shorter than 32 characters).

**Network.** Only nginx is reachable from the internet. The app listens on
`127.0.0.1:3020`; Postgres and Redis are on a private Docker network with no
published ports and no route to the internet. nginx trusts a visitor's real
address only when the connection comes from Cloudflare's published ranges, so a
forged `CF-Connecting-IP` header changes nothing (tested both ways).

**Transport and headers.** Cloudflare Full (strict) with an Origin Certificate,
HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a
Permissions-Policy, and an enforced Content-Security-Policy that allows only the
site's own origin (`object-src 'none'`, `frame-ancestors 'none'`,
`base-uri 'self'`, `form-action 'self'`). The one exception is Sentry's address,
added only if you switch Sentry on. Each header is sent once.

**Abuse limits.** Per-visitor limits on creating and editing profiles, saving
grabs, reading results and generating gift ideas, a global ceiling on AI calls
per hour across all visitors, and a coarser per-address limit in nginx
(including a tighter one for POST requests), plus a 256 KB request body limit
and short timeouts.

**Access control.** There are no accounts. Access is by link: the private
`/friends/<id>` link belongs to the giver, the `/play/<token>` link to the
receiver. They are different random identifiers, and the receiver's page never
contains the giver's id (tested against the running stack). Pages are
`noindex` and `no-store`.

**Housekeeping route.** `/api/cron/maintenance` needs a secret (compared in
constant time; refuses everything if unset), is blocked by nginx from the
internet, and is called only on the loopback address. There is no other debug or
internal route.

**Privacy of logs.** Logs and error reports remove profile ids, emails, IP
addresses and database error text, and never include request bodies. The nginx
access log masks ids and the end of addresses.

**Containers.** The app runs as a non-root user with a read-only filesystem, all
Linux capabilities dropped, no privilege escalation, and memory limits. Images
and base images are pinned to exact versions.

**Cookies.** The app sets none, so there is nothing to mark `Secure`. It keeps
up to five recent profiles (name, private link id and share token) in the
browser's `localStorage` so the owner can find them again.

**Dependencies.** On the day of this change `pnpm audit` reported no critical or
high advisories.

**Backups.** Nightly, to a private bucket, with a restore drill and a tested
restore. See [backup.md](backup.md) and [restore.md](restore.md).

## Not covered (residual risks)

1. **Links are the only key.** Anyone who has a profile link has full owner
   access (see results, edit). A link in a chat, a screenshot or browser history
   can be reused. Mitigations: random identifiers, no referrer, no indexing, and
   ids masked in the access log. The owner can delete the profile from its page, which
   kills both links; there is no way to revoke just one.
2. **The receiver can guess from the emojis.** Their browser gets an emoji and a
   clue for every box, but not its name, reason or price (decision D2, option a).
3. **Interests, hobbies, dislikes and free-text notes go to Google's Gemini API** (open decision D5). The friend's name is stripped, but notes can still identify someone, and on the free tier Google may use prompts to improve its products. The notes field warns people about this.
4. **No automatic deletion by default** (open decision D7). Owners can delete a
   profile with the delete button. Deleted data also remains in backups until they expire.
5. **The CSP still allows inline scripts and styles** (`'unsafe-inline'`). The
   framework's own startup scripts need it unless every page is rendered
   per request with a nonce. Without third-party origins, `object-src 'none'`
   and `frame-ancestors 'none'`, the practical exposure is small, but it is
   weaker than a nonce-based policy.
6. **Unknown play links return HTTP 200 with a "not found" page** instead of 404,
   because the page streams its loading state first. No information is leaked
   (a real profile id gets the same page as a made-up one); it only matters for
   search engines and monitors.
7. **Rate limits are per address.** Many people behind one network share a limit.
   If Redis is down, limits fall back to per-process counters (the health check
   then reports `degraded`) and are weaker. A spread-out flood can use up the
   hourly AI ceiling, which makes the AI feature unavailable to everyone until it
   resets. A Cloudflare rate limiting rule helps; the values are in
   [dns-cloudflare.md](dns-cloudflare.md), section 6.
8. **AI output is checked for shape, not for sense.** Broken, repeated or missing
   gifts are refused and never stored (`parseGifts` in `lib/gemini.ts`), but the
   model can still suggest something odd or overpriced. It cannot run code.
9. **One server, one copy of the data.** Up to a day of data can be lost to a
   disk failure (nightly backups), recovery is manual, there is no failover, and
   nothing alerts you when a backup fails. Run the restore drill monthly and look
   at the timer's log weekly ([backup.md](backup.md)).
10. **Root and the Docker socket.** Deploys and backups run as root, and anyone
    with the Docker socket is effectively root on the server. The systemd units
    are sandboxed as far as that allows.
11. **The nginx error log contains raw request addresses**, including profile
    ids. Only the access log is masked. Keep error logs short-lived (the
    default log rotation keeps about two weeks).
12. **The origin can be reached directly** by anyone who learns the server's
    address, which skips Cloudflare's protections. Forged headers still do not
    work, but the traffic is not filtered. The optional Authenticated Origin Pulls
    step in [dns-cloudflare.md](dns-cloudflare.md) closes this.
13. **Patching is manual.** Base images and packages are pinned, so security fixes
    in them arrive only when you update the pins and redeploy. Repeat
    `pnpm audit`, and rebuild the images with updated base versions, about once a
    month. Keep the server's own system updates on as well.
14. **The recent-profiles list in the browser** holds private links in
    `localStorage`. On a shared computer, clear the site's data after use.

## A protection that changed in this release

The previous release marked the giver's profile id as "never send to a browser"
using a React feature that is shared by the whole server process. In practice it
also blocked the owner's own page for a while after any receiver opened a play
link, so the owner got an error page. That marking was removed. The id is kept
out of receiver pages by what the receiver's code is allowed to read (it never
selects the id), the receiver row is still blocked from being passed to browser
code, and two tests guard it: a unit test and a page-level check
(`tests/smoke/flows.sh`) that opens both pages in the order that used to fail
and searches the receiver's HTML for the id.

## Reporting a problem

If you find a security problem in a running site, take it offline first. This
removes only GiftClaw's nginx site and leaves every other site on the server
running:

```bash
sudo rm /etc/nginx/sites-enabled/giftclaw.conf
sudo nginx -t && sudo systemctl reload nginx
```

Fix the problem and deploy ([deploy.md](deploy.md)), then bring the site back:

```bash
sudo ln -s /etc/nginx/sites-available/giftclaw.conf /etc/nginx/sites-enabled/giftclaw.conf
sudo nginx -t && sudo systemctl reload nginx
```

Rotate any secret that may have been exposed: change it in the settings file and
restart ([deploy.md](deploy.md), "Changing a setting without rebuilding").
