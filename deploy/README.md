# Deploying smetka.mk (Synology, Container Manager)

**How it works:**
1. A push to `master` that changes `deploy/coming-soon/` runs `.github/workflows/deploy-coming-soon.yml`.
2. That workflow builds an nginx image for amd64 and arm64 and pushes it to `ghcr.io/ivannajdovski/smetka-coming-soon`.
3. The workflow's `deploy` job then runs on the NAS itself, on a GitHub runner (`synology/runner/`). It pulls the new image and restarts the container with `synology/docker-compose.yml`, seconds after the build.
4. A Cloudflare Tunnel (`synology/tunnel/`) serves `https://smetka.mk` from the container.

The runner connects out to GitHub and the tunnel connects out to Cloudflare, so nothing on the NAS is opened to the internet. The site container listens only on `127.0.0.1:8090` (8080 is Pi-hole on this NAS).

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

### 4. Cloudflare Tunnel (DNS, HTTPS, no open ports)
The home IP changes, so the site is served through a Cloudflare Tunnel: `cloudflared` on the NAS (`synology/tunnel/`) connects out to Cloudflare, and Cloudflare sends `smetka.mk` down it. No router forward, no reverse proxy, no certificate on the NAS, and an IP change doesn't matter.

1. **Move the DNS to Cloudflare** (free plan): Cloudflare → Add a domain → `smetka.mk` → Free. It imports the existing records. Then at the registrar (uhost.mk), replace the nameservers with the two Cloudflare shows. `.mk` nameserver changes can take a few hours; Cloudflare emails when the domain is active.
2. **Create the tunnel:** Cloudflare → Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared, name `smetka-nas`. Copy the token from the install command (the long value after `--token`).
3. **Run it on the NAS:** Container Manager → Project → Create, name `smetka-tunnel`, a folder of its own (e.g. `docker/smetka-tunnel`), *Create docker-compose.yml*, paste `synology/tunnel/docker-compose.yml` and replace `${TUNNEL_TOKEN:?…}` with the token in quotes (Container Manager has no field for environment variables; that copy stays on the NAS). Skip the Web Station portal. The wizard's **Next** unlocks once the connector shows **Connected**.
4. **Public hostnames** (the tunnel → Public Hostname → Add): `smetka.mk` → service `HTTP`, `localhost:8090`; the same for `www.smetka.mk`. Cloudflare replaces the old `A`/`CNAME` records for those names with tunnel records; delete any old `A` record it leaves behind.
5. **HTTPS:** SSL/TLS → Edge Certificates → turn on **Always Use HTTPS**. Cloudflare holds the certificate.
6. **Check** `https://smetka.mk` and `https://www.smetka.mk`, then close the old way in: remove the 80 and 443 forwards from the router (DSM → External Access → Router Configuration) and the `smetka.mk` / `www.smetka.mk` reverse-proxy rules and Let's Encrypt certificate in DSM.

Unlike the runner's, the token stays in the project: `cloudflared` reads it on every start. Anyone with it can serve traffic for the tunnel, so keep it only there; if it leaks, refresh it on the tunnel's page and update the project.

To update `cloudflared`, change its image version in `synology/tunnel/docker-compose.yml` and rebuild the `smetka-tunnel` project in Container Manager. Cloudflare supports a release for about a year.

## Changing the page
Edit `deploy/coming-soon/index.html` and merge to `master`. The workflow builds the image within a couple of minutes, and the `deploy` job restarts it on the NAS right after. A change to `synology/docker-compose.yml` is applied the same way; don't edit the copy on the NAS.

If the NAS is off when a deploy runs, the job waits in the queue (up to a day) and runs once the runner is back; after that, use **Run workflow**.

To run it locally: `docker build -t smetka-coming-soon deploy/coming-soon && docker run --rm -p 8090:80 smetka-coming-soon`.

To update the runner, change its image version in `synology/runner/docker-compose.yml` and redeploy the `smetka-runner` stack in Portainer. GitHub stops accepting runners that fall too far behind.

## Later
The real site (`apps/web`, `services/api`, Postgres) can follow the same pattern:
- more images built by Actions;
- more services in `synology/docker-compose.yml`, deployed by the same runner job;
- more public hostnames on the tunnel.

When it replaces this page, point `smetka.mk` at the web container and delete `deploy/coming-soon/`.
