# Deploying smetka.mk (Synology, Container Manager)

**How it works:**
1. A push to `master` that changes `deploy/coming-soon/` runs `.github/workflows/deploy-coming-soon.yml`.
2. That workflow builds an nginx image for amd64 and arm64 and pushes it to `ghcr.io/ivannajdovski/smetka-coming-soon`.
3. The workflow's `deploy` job then runs on the NAS itself, on a GitHub runner (`synology/runner/`). It pulls the new image and restarts the container with `synology/docker-compose.yml`, seconds after the build.
4. DSM's reverse proxy serves `https://smetka.mk` from the container.

The runner connects out to GitHub, so nothing on the NAS is opened for it. The site container listens only on `127.0.0.1:8090` (8080 is Pi-hole on this NAS).

**The runner controls Docker on the NAS.** Whoever can change workflows on `master` can run anything on the NAS through it. That's acceptable only because the repo is private and only the owner pushes to it. Never add a `pull_request` trigger to a job that runs on it, and don't make the repo public while the runner is registered.

## One-time setup

### 1. Let the NAS pull the image
After the workflow has run once:
- Open GitHub → your profile → Packages → `smetka-coming-soon` → Package settings, and set visibility to **Public**. The image holds only the static page.
- If you'd rather keep it private, create a classic personal access token with only `read:packages`, then run once on the NAS: `docker login ghcr.io -u <github user>` with that token as the password.

### 2. Start the runner on the NAS
1. On GitHub: the repo → Settings → Actions → Runners → **New self-hosted runner**. Copy the token from the `./config.sh --token ...` line (it expires after an hour, and is used once).
2. In Portainer → Stacks → Add stack:
   - name: `smetka-runner` (not `smetka`; see the note in its compose file);
   - paste `synology/runner/docker-compose.yml`;
   - environment variable `RUNNER_TOKEN` = the token from step 1;
   - deploy.
3. Back on GitHub's Runners page, `smetka-nas` should show as **Idle** with the labels `self-hosted` and `nas`.
4. Remove `RUNNER_TOKEN` from the stack afterwards. The registration is kept in the `runner-config` volume, so restarts and updates don't need a new token. If the volume is ever deleted, register again with a new token.

### 3. First deploy
Actions → `deploy-coming-soon` → **Run workflow** on `master`. The `image` job builds and pushes; the `deploy` job, on the NAS, creates the `smetka-coming-soon` container. Check it from an SSH session on the NAS: `curl -I http://127.0.0.1:8090` should answer `200`. It isn't reachable from your network on purpose.

### 4. DNS and the router
- **DNS:** at the smetka.mk registrar, add an `A` record for `smetka.mk` and for `www`, pointing to your public IP. It's shown at https://ifconfig.me from home.
- **If your IP changes:** most home connections get a changing IP. In that case:
  - turn on DDNS in DSM (Control Panel → External Access → DDNS, for example `yourname.synology.me`);
  - set `www` as a `CNAME` to that DDNS name;
  - keep the apex `A` record up to date, or use a DNS host that supports ALIAS records.
- **Router:** forward TCP **80** and **443** to the NAS. Port 80 is needed for the Let's Encrypt check.
- **CGNAT:** if your ISP uses carrier-grade NAT (the router's WAN IP differs from ifconfig.me), port forwarding can't work. Use a Cloudflare Tunnel instead.

### 5. HTTPS and the reverse proxy
1. Control Panel → Security → Certificate → Add → **Get a certificate from Let's Encrypt**, with domain `smetka.mk` and alternative name `www.smetka.mk`.
2. Control Panel → Login Portal → Advanced → **Reverse Proxy** → Create:
   - source: `HTTPS`, `smetka.mk`, port `443`; turn on HSTS;
   - destination: `HTTP`, `localhost`, port `8090`.
3. Add the same rule for `www.smetka.mk`.
4. Back in Certificate → Settings, assign the new certificate to both reverse-proxy entries.

## Changing the page
Edit `deploy/coming-soon/index.html` and merge to `master`. The workflow builds the image within a couple of minutes, and the `deploy` job restarts it on the NAS right after. A change to `synology/docker-compose.yml` is applied the same way; don't edit the copy on the NAS.

If the NAS is off when a deploy runs, the job waits in the queue (up to a day) and runs once the runner is back; after that, use **Run workflow**.

To run it locally: `docker build -t smetka-coming-soon deploy/coming-soon && docker run --rm -p 8090:80 smetka-coming-soon`.

To update the runner, change its image version in `synology/runner/docker-compose.yml` and redeploy the `smetka-runner` stack in Portainer. GitHub stops accepting runners that fall too far behind.

## Later
The real site (`apps/web`, `services/api`, Postgres) can follow the same pattern:
- more images built by Actions;
- more services in `synology/docker-compose.yml`, deployed by the same runner job;
- more reverse-proxy rules.

When it replaces this page, point `smetka.mk` at the web container and delete `deploy/coming-soon/`.
