# Deploying smetka.mk (Synology NAS)

**How it works:**
1. A push to `master` that touches the site, the API, ingest, `packages/` or `deploy/` runs `.github/workflows/deploy.yml`.
2. That workflow builds two images for amd64 and arm64 and pushes them to `ghcr.io/ivannajdovski/`:
   - `smetka-web` (`docker/web.Dockerfile`): `apps/web` as a Next.js standalone server.
   - `smetka-server` (`docker/server.Dockerfile`): `services/api` plus `services/ingest` (Python via uv, Tesseract with Macedonian, the PostgreSQL 17 client).
3. The workflow's `deploy` job then runs on the NAS, on a GitHub runner (`synology/runner/`), and applies `synology/docker-compose.yml`:
   - `postgres`: the main database, on the LAN only;
   - `api`: the public read-only API (`node dist/public`);
   - `worker`: the daily ingest scheduler (`node dist/worker`);
   - `web`: the site, on `127.0.0.1:8090`.
4. A Cloudflare Tunnel (`synology/tunnel/`) serves `https://smetka.mk` from the web container. The browser calls the API under `https://smetka.mk/api/...`, which Next.js forwards to the api container, so the API has no hostname of its own.

The runner connects out to GitHub and the tunnel connects out to Cloudflare, so nothing on the NAS is opened to the internet. Postgres listens on the NAS's LAN address (port 5433), for the admin app and the scripts on the PC; never forward that port on the router.

**The runner controls Docker on the NAS.** Whoever can change workflows on `master` can run anything on the NAS through it. That's acceptable only because the repo is private and only the owner pushes to it. Never add a `pull_request` trigger to a job that runs on it, and don't make the repo public while the runner is registered.

**What stays on the PC:** the price-list archive (`data/archive`, 116 GB), the milestones and older snapshots, and the admin app (`apps/admin`, local only). The NAS starts its own archive from the day its worker takes over.

## One-time setup

### 1. Pulling the images
Nothing to do: the packages stay private. The deploy job logs in to ghcr.io inside the throwaway Compose container with the run's own `GITHUB_TOKEN` (`packages: read`), and no login is kept on the NAS. The images carry the `org.opencontainers.image.source` label, which links each package to this repo; if a pull says `unauthorized`, check the package's settings → Manage Actions access lists this repo.

### 2. Start the runner on the NAS
1. On GitHub: the repo → Settings → Actions → Runners → **New self-hosted runner**. Copy the token from the `./config.sh --token ...` line (it expires after an hour, and is used once).
2. In Portainer → Stacks → Add stack:
   - name: `smetka-runner` (not `smetka`; see the note in its compose file);
   - paste `synology/runner/docker-compose.yml`;
   - environment variable `RUNNER_TOKEN` = the token from step 1;
   - deploy.
3. Back on GitHub's Runners page, `smetka-nas` should show as **Idle** with the labels `self-hosted` and `nas`.
4. Remove `RUNNER_TOKEN` from the stack afterwards. The registration is kept in the `runner-config` volume, so restarts and updates don't need a new token. If the volume is ever deleted, register again with a new token.

### 3. Secrets and variables
Repo → Settings → Environments → `nas` (created by the first run, or add it). Values are never in the repo or the compose file; the deploy job hands them to Compose by name.

**Variables:**
- `SMETKA_DATA_DIR`: the NAS folder for everything kept, e.g. `/volume1/docker/smetka`. It holds `postgres/` and `data/` (`archive/`, `logs/`, `uploads/`, `cache/`, `db-snapshots/`, like the repo's `data/`). Create it in File Station first.
- `SMETKA_PG_BIND`: the NAS's LAN address, where Postgres listens (5433).
- `INGEST_SCHEDULER_ENABLED`: leave unset (off) until the data move below is done, then `true`.
- `CLOUDFLARE_R2_PUBLIC_BASE_URL`: `https://img.smetka.mk`.
- Optional: `SMETKA_PG_SHARED_BUFFERS` (default `1GB`), `SMETKA_PG_EFFECTIVE_CACHE_SIZE` (`3GB`) and `SMETKA_PG_WORK_MEM` (`32MB`): Postgres memory, sized for a NAS with 4 GB+ RAM; on less, halve the first two. A change restarts Postgres on the next deploy that finds no ingest or gold run going.
- Accounts: secret `JWT_SECRET` (a long random string, not the local API's) and variable `NEXT_PUBLIC_ACCOUNTS_ENABLED=true` turn on log in, saved products and Shop now. Sign-up stays closed (no Sign up or Log in button; open /login directly) unless `NEXT_PUBLIC_SIGNUP_ENABLED` and `AUTH_SIGNUP_ENABLED` are `true`. Variable `NEXT_PUBLIC_RECEIPTS_ENABLED=true` adds Scan receipt for logged-in users: the site's button, menu item and Receipts page, and the receipt routes in `dist/public` (passed to the API as `RECEIPTS_ENABLED`). The photo is read in the browser; only the code's text and the printed lines reach the server. Variable `NEXT_PUBLIC_RECEIPT_PHOTO_READ_ENABLED=true` adds a Gemini checkbox to Scan receipt: when ticked, the photo goes to the API (`RECEIPT_PHOTO_READ_ENABLED`), which sends it to Gemini with the `RECEIPT_GEMINI_API_KEY` secret (a paid project's key with prepaid credit and a monthly cap, `docs/play-store-guide.md` step 1.5; until it's set the deploy passes the free `GEMINI_API_KEY`, whose daily quota the night's silver and gold also use, and under whose terms Google may use the photos: when the paid key comes, change the consent and privacy texts back) and never stores it. The deploy fails while `JWT_SECRET` is missing. Account emails (forgot password, confirm email) go out over SMTP: variables `SMTP_HOST`, `SMTP_PORT` (default 587; 465 uses TLS from the start) and `MAIL_FROM`, secrets `SMTP_USER` and `SMTP_PASS`, from any provider (Resend, Brevo, Amazon SES...). The sending domain needs the provider's SPF/DKIM records in Cloudflare DNS, or the mails land in spam. While `SMTP_HOST` is empty the forms still answer but nothing is sent. A second provider can back the first up: variables `SMTP_FALLBACK_HOST` and `SMTP_FALLBACK_PORT`, secrets `SMTP_FALLBACK_USER` and `SMTP_FALLBACK_PASS` (for example Resend first, Brevo `smtp-relay.brevo.com` port 587 second); a message the first server refuses (its daily limit, an outage) goes out through the second. Both providers need their DNS records, and the root domain keeps a single SPF record that includes every provider that sends from it.
- Optional: `NEXT_PUBLIC_UMAMI_URL`, `NEXT_PUBLIC_UMAMI_WEBSITE_ID` (baked into the web image), and `SMETKA_PLATFORMS` (`linux/amd64` once the NAS is known to be Intel/AMD, which halves the build time).
- Optional: `SMETKA_BUILD_ON=nas` builds the images on the NAS runner instead of GitHub's machines. Without it the workflow still falls back to the NAS on its own when the GitHub build fails, which is what happens once the private repo's monthly Actions minutes are spent (self-hosted jobs use no minutes). The NAS build is amd64 only and loads the NAS for a few minutes.

**Secrets:**
- `POSTGRES_PASSWORD`: a new long random password, used once when the database is created. Changing it later means `ALTER ROLE smetka PASSWORD ...` in Postgres too.
- The worker's keys, as in `services/ingest/.env` and `services/api/.env`: `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GROK_API_KEY`, `MISTRAL_API_KEY`, `NVIDIA_API_KEY`, `COHERE_API_KEY`, `SAMBANOVA_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `WORKERS_AI_CLOUDFLARE_API_KEY`, `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME`, optional `ALERT_WEBHOOK_URL`. Unset ones are passed as empty.

### 4. First deploy and the data move
1. Actions → `deploy` → **Run workflow** on `master`. On the NAS this starts an empty `postgres`, `api`, `worker` (scheduler off) and `web`, and removes the coming-soon container. Until step 4 the site shows no data.
2. On the PC, stop the local daily runs: check `pgrep -af "poll_daily|run_daily|run_gold"` is empty, then `systemctl --user stop smetka-worker.service`.
3. On the PC, dump without the Serbian and Croatian price rows (8.5 GB of the 10 GB; the tables themselves come along, empty):
   ```
   docker compose exec -T postgres pg_dump -U smetka -Fc \
     --exclude-table-data=rs_price_observations --exclude-table-data=hr_price_observations \
     smetka > data/db-snapshots/smetka-nas-move.dump
   ```
4. Restore it into the NAS (from the PC, over the LAN; the local container's `pg_restore` is 17 like the NAS):
   `docker compose exec -T postgres pg_restore --no-owner -d "postgres://smetka:<password>@<SMETKA_PG_BIND>:5433/smetka" < data/db-snapshots/smetka-nas-move.dump`
   then compare the row counts with the dump's (`scripts/db-snapshot.sh`'s list).
5. Copy `data/uploads/` (253 MB) to `$SMETKA_DATA_DIR/data/uploads/` (File Station, or `rsync`/`scp` over SSH).
6. Set `INGEST_SCHEDULER_ENABLED=true` and run the workflow again: the NAS worker now runs the daily ingest at 11:00 and the gold run after the last chain.
7. Point the PC at the NAS (next section). Keep the local Postgres as it is, as a fallback, and don't start the local worker again: two workers would each archive and write the same day.

### 5. Postgres from the PC
- DSM → Control Panel → Security → Firewall: allow TCP 5433 from the PC's subnet only (or the PC's address).
- In `services/api/.env` and `services/ingest/.env`, set `DATABASE_URL=postgres://smetka:<password>@<SMETKA_PG_BIND>:5433/smetka`, then restart `smetka-api.service`. The admin app (which goes through that local API), the API and every ingest script then work on the NAS's data.
- `pnpm db:snapshot` and `db:restore` still use the local Postgres container. To dump the NAS from the PC: `SMETKA_DB_DIRECT=1 pnpm db:snapshot -- "<desc>"` (with `DATABASE_URL` set to the NAS), which needs `pg_dump` 17 on the PC.

**Daily dumps on the NAS:** `run_gold_daily.sh` ends with `scripts/db-snapshot.sh`, which inside the worker (`SMETKA_DB_DIRECT=1`) dumps straight from `postgres` to `$SMETKA_DATA_DIR/data/db-snapshots/` and keeps the newest 3. A NAS failure takes that folder with it, so the run then uploads the dump, encrypted, off the NAS (`services/ingest/offsite_backup.py`).

**Off-site copies (R2):** the dump holds account data (emails, password hashes, lists), so it goes encrypted to a bucket of its own, never the images bucket (`img.smetka.mk` serves that one publicly).
1. Cloudflare → R2 → Create bucket, e.g. `smetka-backups`. Leave public access off: no custom domain, no r2.dev URL.
2. R2 → Manage API tokens → Create: *Object Read & Write*, limited to that bucket. Put its keys in secrets `BACKUP_R2_ACCESS_KEY_ID` and `BACKUP_R2_SECRET_ACCESS_KEY` (without them the images token is used, which works only if it can reach every bucket).
3. Variable `BACKUP_R2_BUCKET` = the bucket's name; secret `BACKUP_PASSPHRASE` = a long random passphrase. Save the passphrase in a password manager as well: GitHub never shows a secret again, and without it the copies can't be decrypted.
4. Redeploy. Each night's log (`data/logs/gold_daily_*.log`) shows `=== off-site backup` and `uploaded … -> …`. To try it at once: `docker exec smetka-worker sh -c 'cd /app/services/ingest && uv run python offsite_backup.py'`.

It keeps at most 7 copies: the newest 4 and the last one of each of the 3 weeks before, so it reaches back about 3 weeks (about 1.5 GB at 216 MB each; R2's free 10 GB also holds the images bucket). Restore: `uv run python offsite_backup.py --list`, then `--fetch <key> --out restore.dump` (decrypts and checks the sha256), then `pg_restore` as in step 4 above. Without the settings the step logs a warning and the run goes on.

### 6. Cloudflare Tunnel (DNS, HTTPS, no open ports)
The home IP changes, so the site is served through a Cloudflare Tunnel: `cloudflared` on the NAS (`synology/tunnel/`) connects out to Cloudflare, and Cloudflare sends `smetka.mk` down it. No router forward, no reverse proxy, no certificate on the NAS, and an IP change doesn't matter.

1. **Move the DNS to Cloudflare** (free plan): Cloudflare → Add a domain → `smetka.mk` → Free. It imports the existing records. Then at the registrar (uhost.mk), replace the nameservers with the two Cloudflare shows. `.mk` nameserver changes can take a few hours; Cloudflare emails when the domain is active.
2. **Create the tunnel:** Cloudflare → Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared, name `smetka-nas`. Copy the token from the install command (the long value after `--token`).
3. **Run it on the NAS:** Container Manager → Project → Create, name `smetka-tunnel`, a folder of its own (e.g. `docker/smetka-tunnel`), *Create docker-compose.yml*, paste `synology/tunnel/docker-compose.yml` and replace `${TUNNEL_TOKEN:?…}` with the token in quotes (Container Manager has no field for environment variables; that copy stays on the NAS). Skip the Web Station portal. The wizard's **Next** unlocks once the connector shows **Connected**.
4. **Public hostnames** (the tunnel → Public Hostname → Add): `smetka.mk` → service `HTTP`, `localhost:8090` (the web container); the same for `www.smetka.mk`. Cloudflare replaces the old `A`/`CNAME` records for those names with tunnel records; delete any old `A` record it leaves behind.
5. **HTTPS:** SSL/TLS → Edge Certificates → turn on **Always Use HTTPS**. Cloudflare holds the certificate.
6. **Check** `https://smetka.mk` and `https://www.smetka.mk`, then close the old way in: remove the 80 and 443 forwards from the router (DSM → External Access → Router Configuration) and the `smetka.mk` / `www.smetka.mk` reverse-proxy rules and Let's Encrypt certificate in DSM.

Unlike the runner's, the token stays in the project: `cloudflared` reads it on every start. Anyone with it can serve traffic for the tunnel, so keep it only there; if it leaks, refresh it on the tunnel's page and update the project.

The worker runs at the lowest CPU priority (`nice -n 15` in its compose `command`, inherited by every script it starts): a heavy parse once took every core and the site answered 502/530. Docker's `cpus` / `cpu_shares` can't be used: Synology's kernel has no CFS quota, and the deploy failed with "NanoCPUs can not be set". It takes effect when the deploy restarts the worker, which it skips while a run is in progress.

`cloudflared` runs with `--protocol http2`: on the default QUIC (UDP) the tunnel lost its connection every few minutes and the site answered 502/530 while the NAS itself was fine. A change to the tunnel's compose file reaches the NAS only when you copy it into the `smetka-tunnel` project and rebuild it; the deploy job doesn't touch it.

To update `cloudflared`, change its image version in `synology/tunnel/docker-compose.yml` and rebuild the `smetka-tunnel` project in Container Manager. Cloudflare supports a release for about a year.

## Visitor stats (Umami)
`synology/stats/docker-compose.yml`, its own Portainer stack `smetka-stats` (Umami 3.5.0 + its own Postgres, separate from the app's).
1. **Stack:** Portainer → Stacks → Add stack, name `smetka-stats`, paste the file. Under Environment variables add `UMAMI_DB_PASSWORD` and `UMAMI_APP_SECRET` (two different long random strings). Deploy.
2. **Address:** the tunnel's public hostname `stats.smetka.mk` → HTTP `localhost:8091`.
3. **First login** at `https://stats.smetka.mk`: `admin` / `umami`. Change that password at once (Settings → Profile).
4. **Website:** Settings → Websites → Add, domain `smetka.mk`. Its website id plus the URL go in the repo variables `NEXT_PUBLIC_UMAMI_URL=https://stats.smetka.mk` and `NEXT_PUBLIC_UMAMI_WEBSITE_ID`; then run the deploy workflow (they're baked into the web image).

## Cloudflare protection (dashboard, smetka.mk zone)
- **Cache rule** "Images from R2": `img.smetka.mk` eligible for cache, query string ignored, so floods are served from Cloudflare, not billed as R2 reads. Check with a GET (`curl -s -o /dev/null -D -`): a HEAD always says `DYNAMIC`.
- The R2 bucket's `r2.dev` URL is **disabled**; only `img.smetka.mk` serves images.
- **Rate limiting rule**: `img.smetka.mk` and `smetka.mk/api/*`, 300 requests per 10 s per IP, then blocked for 10 s. One home-page visit makes about 80-130 requests.
- A **billing budget alert** emails at $1 of spend.
- **The API's own limits and log** (`services/api/src/common/traffic/`): per visitor IP per minute, barcode searches 20, product routes 120, shopping plans and routes 60, the rest 600, then 429. Who uses it most, hourly: `docker logs smetka-api 2>&1 | grep Traffic`. An IP in there with thousands of product requests and a non-browser user agent is a scraper: block it in Cloudflare (Security → WAF → Tools → IP Access Rules). HTML pages are rendered server-side, so a scraper reading pages instead of `/api` passes neither these limits nor the Cloudflare rule.
- **Daily limits** (same folder, `DAILY_LIMITS`): per visitor per UTC day, 10,000 products in listings, 1,500 product page calls, 10,000 price checks, 200 barcodes. They **only log and alert** until variable `TRAFFIC_DAILY_ENFORCE=true` (then redeploy). Before turning it on, read about a week of `docker logs smetka-api 2>&1 | grep -E "today |daily limit"`: a limit should sit well above the heaviest real visitors, since mobile customers share IPs. Admin > Traffic shows the same counts for 30 days (migration 0123), and blocks an address or one browser on it. Alerts go to secret `ALERT_WEBHOOK_URL`, which must accept `{ "text": ... }` (Slack does); they carry a masked IP, the full one is in the log.
- **The visitor's network, for Admin > Traffic** (free plan): Rules → Overview → Create rule → **Request Header Transform Rule**. Name `visitor network`; *Custom filter expression* `(http.host eq "smetka.mk")` (or all requests); Modify request header: **Set dynamic**, header name `x-visitor-asn`, value `to_string(ip.src.asnum)`; Deploy. It replaces any value the visitor sends. Without it the page shows no network names.
- **Bot Fight Mode is on. Turn it off before the mobile app calls the API**: the free plan can't exempt a path, and it would challenge the app's requests.

## Changing the site
Merge to `master`. The workflow builds both images in a few minutes and the `deploy` job restarts the containers right after. A change to `synology/docker-compose.yml` is applied the same way; don't edit the copy on the NAS.

- The worker is restarted only when no ingest or gold run is in progress; otherwise that deploy leaves it on the old image, and the next deploy (or **Run workflow**) picks it up.
- A new migration (`services/api/drizzle/NNNN_*.sql`) is applied to the NAS database before the merge that needs it: Actions → **migrate** → Run workflow, with the file name and the PR's branch (`.github/workflows/migrate.yml`, runs psql in `smetka-postgres` on the NAS runner), or by hand with `psql -v ON_ERROR_STOP=1 -f ...` from the PC.
- `NEXT_PUBLIC_*` values are baked into the web image at build: change the variable, then run the workflow.
- The sitemap built into the image is empty (no API during the build); it fills on the first revalidation, within an hour of a deploy.

**When accounts launch (car routes for Shop now):** the API's `POST /shop/route` (and the distances `POST /shop/plan` compares) needs OSRM. Copy the `osrm` service from the root `docker-compose.yml` into `synology/docker-compose.yml`, with the volume `"${SMETKA_DATA_DIR}/data/osrm:/data"` and no published port; set `OSRM_URL: "http://osrm:5000"` on the API that serves accounts; and add `osrm` to the deploy job's `services`. It needs about 300 MB of RAM and refreshes its map data on its own every 30 days. Without it, the map draws straight lines.

If the NAS is off when a deploy runs, the job waits in the queue (up to a day) and runs once the runner is back; after that, use **Run workflow**.

To try the images locally (against the local database):
```
docker build -f deploy/docker/server.Dockerfile -t smetka-server:test .
docker build -f deploy/docker/web.Dockerfile --build-arg API_INTERNAL_URL=http://localhost:3091 -t smetka-web:test .
docker run --rm --network host -e DATABASE_URL=... -e PORT=3091 smetka-server:test
docker run --rm --network host -e PORT=3093 -e API_URL=http://localhost:3091 smetka-web:test
```

To update the runner, change its image version in `synology/runner/docker-compose.yml` and redeploy the `smetka-runner` stack in Portainer. GitHub stops accepting runners that fall too far behind.

`deploy/coming-soon/` is no longer deployed; delete it once the site is live.

### Web notification center

Apply 0103_savings.sql, 0104_availability_alerts.sql and 0105_web_notifications.sql in order before deploying this branch. The web build needs accounts enabled. The worker writes inbox entries after price refreshes by default. Set WEB_NOTIFICATIONS_ENABLED=false to disable this. Mobile Expo delivery has its own variable, `PUSH_ENABLED=true` (off when unset): the worker then sends app users at most one notification a day, after the day's prices are in. It takes effect once a deploy restarts the worker, which waits for a running ingest or gold run.

The inbox works without browser credentials. To enable browser delivery, generate one stable key pair from services/api with `pnpm exec web-push generate-vapid-keys`. Set VAPID_PUBLIC_KEY as a deployment variable and VAPID_PRIVATE_KEY as a worker secret. Keep the private key out of the web build and public API. The optional VAPID_SUBJECT defaults to https://smetka.mk. Use HTTPS or localhost. A key change requires browsers to subscribe again.

For a smoke test, open /notifications while signed in, select Settings and enable alerts on that device. After a matching price refresh, check the unread count, open the product or list, and confirm the badge clears. PUSH_DRY_RUN=true skips external delivery but still records inbox rows. Reprocessing the same day skips existing events, including dry-run entries.

### Live web inbox

Deploy the API and the price worker together. Keep WEB_NOTIFICATIONS_ENABLED=true on the worker to generate inbox entries. The API needs a PostgreSQL connection that supports session-level LISTEN on the same database as the worker. If using a transaction pooler, give the API a direct or session-pooled connection. No additional migration is needed after 0105 for SSE.

Forward GET /notifications/stream with its Authorization header, disable response buffering, and allow idle periods longer than the 20-second heartbeat. The authenticated stream sends a ready event on connection or database listener recovery and a changed event for inbox writes and read updates. Each event is a single SSE data line. Clients reconnect when the access token expires or after five minutes to revalidate the session.

GET /notifications/missed?after=123 returns the signed-in user's next 30 entries in ascending ID order, excluding 123, plus more and the total unread count. Use after=0 to start from the beginning. While more is true, pass the last returned item's ID as after. The web inbox uses this check on connection and reloads the latest filtered pages when it detects a gap.
