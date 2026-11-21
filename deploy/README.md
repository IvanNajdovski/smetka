# Deploying smetka.mk (Synology, Container Manager)

**How it works:**
1. A push to `master` that changes `deploy/coming-soon/` runs `.github/workflows/deploy-coming-soon.yml`.
2. That workflow builds an nginx image for amd64 and arm64 and pushes it to `ghcr.io/ivannajdovski/smetka-coming-soon`.
3. On the NAS, a scheduled task (`synology/update.sh`) pulls the image every 5 minutes and restarts the container when it has changed.
4. DSM's reverse proxy serves `https://smetka.mk` from the container.

GitHub never connects to the NAS, and the container listens only on `127.0.0.1:8080`.

## One-time setup

### 1. Let the NAS pull the image
After the workflow has run once:
- Open GitHub → your profile → Packages → `smetka-coming-soon` → Package settings, and set visibility to **Public**. The image holds only the static page.
- If you'd rather keep it private, create a classic personal access token with only `read:packages`, then run once on the NAS: `docker login ghcr.io -u <github user>` with that token as the password.

### 2. Put the project on the NAS
1. In File Station, create `docker/smetka`. Copy `synology/docker-compose.yml` and `synology/update.sh` into it.
2. In Container Manager → Project → Create:
   - name: `smetka`
   - path: `/volume1/docker/smetka`
   - use the existing `docker-compose.yml`, then build.
3. Check it: `http://<nas-ip>:8080` isn't reachable from your network on purpose, because the port is bound to localhost. From an SSH session on the NAS, `curl -I http://127.0.0.1:8080` should answer `200`.

### 3. Pull updates automatically
Control Panel → Task Scheduler → Create → Scheduled Task → User-defined script:
- user: `root`
- schedule: daily, every 5 minutes
- script: `sh /volume1/docker/smetka/update.sh`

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
   - destination: `HTTP`, `localhost`, port `8080`.
3. Add the same rule for `www.smetka.mk`.
4. Back in Certificate → Settings, assign the new certificate to both reverse-proxy entries.

## Changing the page
Edit `deploy/coming-soon/index.html` and merge to `master`. The workflow builds the image within a couple of minutes, and the NAS picks it up within 5 minutes after that.

To run it locally: `docker build -t smetka-coming-soon deploy/coming-soon && docker run --rm -p 8080:80 smetka-coming-soon`.

## Later
The real site (`apps/web`, `services/api`, Postgres) can follow the same pattern:
- more images built by Actions;
- more services in `synology/docker-compose.yml`;
- more reverse-proxy rules.

When it replaces this page, point `smetka.mk` at the web container and delete `deploy/coming-soon/`.
