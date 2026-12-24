# DNS and Cloudflare

Puts the site behind Cloudflare (proxied) with an Origin Certificate on nginx
and SSL mode Full (strict). Do these in order. Nothing here changes the server
except the two certificate files in section 1.

The domain also serves other sites. Two rules keep them safe:

- Do not change a **zone-wide** setting (SSL mode, caching, firewall) unless you
  have checked every other site on the zone. Use rules that match only this
  hostname.
- Never add a "Cache Everything" rule for this hostname. Profile and play pages
  are private links; caching them would hand one person's page to another.

Throughout, `<HOSTNAME>` is `giftclaw.madebytl.com` and `<SERVER_IP>` is the
server's public address.

## 1. Create the Origin Certificate

The Origin Certificate is only trusted by Cloudflare. That is fine: visitors
talk to Cloudflare, and Cloudflare talks to your server.

1. Cloudflare dashboard, your domain, **SSL/TLS**, **Origin Server**,
   **Create Certificate**.
2. Choose "Generate private key and CSR with Cloudflare", key type **RSA (2048)**.
3. Hostnames: `<HOSTNAME>` (add nothing else, so the certificate only covers this site).
4. Validity: 15 years is the default. A shorter period means renewing sooner.
5. **Create**. The next screen shows the certificate and the private key. The
   private key is shown **once**. Keep the page open.

On the server, create the two files by pasting from that page:

```bash
sudo install -d -m 755 /etc/nginx/ssl/giftclaw
sudo nano /etc/nginx/ssl/giftclaw/origin.pem
sudo nano /etc/nginx/ssl/giftclaw/origin.key
sudo chown root:root /etc/nginx/ssl/giftclaw/origin.pem /etc/nginx/ssl/giftclaw/origin.key
sudo chmod 644 /etc/nginx/ssl/giftclaw/origin.pem
sudo chmod 600 /etc/nginx/ssl/giftclaw/origin.key
```

Paste the **Origin Certificate** block into `origin.pem` and the **Private Key**
block into `origin.key`, each including its `-----BEGIN ...-----` and
`-----END ...-----` lines. Then check that they belong together (the two lines
must print the same value):

```bash
sudo openssl x509 -in /etc/nginx/ssl/giftclaw/origin.pem -noout -pubkey | openssl sha256
sudo openssl pkey -in /etc/nginx/ssl/giftclaw/origin.key -pubout | openssl sha256
```

Never paste the private key anywhere else: not into chat, a ticket or git.

Now go back to [first-time-setup.md](first-time-setup.md) step 6 (nginx) if you
have not done it, and test directly with `scripts/verify-deploy.sh <HOSTNAME> --direct`.

## 2. Make SSL mode Full (strict) for this hostname only

If the whole zone is already Full (strict), skip this section.

1. **Rules**, **Configuration Rules**, **Create rule**.
2. Name: `giftclaw ssl strict`.
3. When incoming requests match: **Hostname** equals `<HOSTNAME>`.
4. Then: **SSL** set to **Full (strict)**.
5. **Deploy**.

Full (strict) makes Cloudflare check the origin certificate, so a stranger on
the network path cannot pretend to be your server.

## 3. Create the DNS record

Only now, after the direct test passed.

1. **DNS**, **Records**, **Add record**.
2. Type **A**, Name `giftclaw`, IPv4 address `<SERVER_IP>`, Proxy status
   **Proxied** (orange cloud), TTL Auto.
3. If the server has a public IPv6 address and nginx listens on it, add an
   **AAAA** record the same way. If you are not sure, skip it.
4. **Save**.

If a record for this name already points at the old hosting, edit that record
instead of adding a second one. The change takes effect within a minute or two
because the record is proxied.

Optional, scoped to this hostname: **Rules**, **Redirect Rules** or the
"Always Use HTTPS" setting. The server redirects plain HTTP itself, so this is
not required.

## 4. Check it from outside

On the server:

```bash
cd /opt/giftclaw/app
scripts/verify-deploy.sh <HOSTNAME>
```

Every line must say `PASS`. Also look at the response headers:

```bash
curl -sI https://<HOSTNAME>/ | grep -iE '^(server|cf-ray|strict-transport|content-security)'
```

Expected: `server: cloudflare`, a `cf-ray` line, an HSTS line and a
`content-security-policy` line.

Then open the site in a browser and walk through the main flow once: create a
profile, open the gift ideas, open the play link in a private window and make a
grab. See that the first profile appears on the owner's page.

## 5. Optional hardening: Authenticated Origin Pulls

Makes nginx refuse any connection that did not come from Cloudflare, even if
someone learns the server's address.

1. Cloudflare: **SSL/TLS**, **Origin Server**, turn on **Authenticated Origin Pulls**
   (zone-wide, it is a client certificate Cloudflare presents; it does not
   change what visitors see). If the zone has other sites on servers that do
   not check it, that is fine: it only adds a certificate.
2. Download Cloudflare's origin pull CA certificate (linked from that page,
   "Cloudflare origin pull CA") to
   `/etc/nginx/ssl/giftclaw/cloudflare-origin-pull-ca.pem`.
3. In `/etc/nginx/sites-available/giftclaw.conf`, remove the `#` in front of the
   two lines `ssl_client_certificate` and `ssl_verify_client on;`.
4. `sudo nginx -t && sudo systemctl reload nginx`.

After this, `verify-deploy.sh <HOSTNAME> --direct` fails (it has no Cloudflare
client certificate). That is expected: test through Cloudflare instead.

## 6. Recommended: a flood guard for the AI actions

The app limits each address and caps AI calls per hour, but a flood can still
use up that hourly cap for everyone. A rate limiting rule stops bursts at the
edge. In Cloudflare: **Security**, **WAF**, **Rate limiting rules**, create one
with these values. Match on the hostname, because the zone serves other sites.

| Field    | Value                                                       |
| -------- | ----------------------------------------------------------- |
| Match    | Hostname equals `<HOSTNAME>` and request method equals POST |
| Count by | IP address                                                  |
| Rate     | 30 requests per 10 seconds                                  |
| Action   | Block for 10 seconds                                        |

## If visitors get error 525

Cloudflare reached nginx but the TLS handshake failed. Failed handshakes never
appear in the access log. Set this site's `error_log` to `info`, reload, make
one request and read the reason, then set it back to `warn`. If it says
`bad cipher`, look for `ssl_protocols`, `ssl_session_*` or cipher lines in this
site's file and remove them: sites sharing an address and port must agree on
them, and a plain `curl` to the server will not show the problem.

## Undo

- To take the site off Cloudflare quickly: set the DNS record to **DNS only**
  (grey cloud) or delete it. Visitors then reach the server directly, where the
  Origin Certificate is not trusted by browsers, so prefer pointing the record
  back at the old hosting.
- To switch nginx off for this site: `sudo rm /etc/nginx/sites-enabled/giftclaw.conf && sudo nginx -t && sudo systemctl reload nginx`. Other sites are unaffected.
