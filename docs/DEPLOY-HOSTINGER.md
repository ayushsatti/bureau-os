# Putting it live on Hostinger

Bureau is a Node.js app with a background worker (the AI team keeps working when nobody has the app open). That needs a server process that stays running.

| Hostinger product | Works? | Notes |
|---|---|---|
| **VPS (KVM 1 or bigger)** | **Yes, recommended** | Full control, always on. KVM 2 (8 GB) is comfortable for many customers. |
| Business / Cloud web hosting with "Node.js app" | Possibly | Hostinger can run Node apps on these plans, but processes may be restarted or put to sleep, which pauses routines. Fine for trying it; use a VPS for paying customers. |
| Premium / single shared hosting (PHP only) | No | Can't run a Node.js process. |

Your earlier Laravel projects ran on shared hosting; this one is different because the agents run continuously.

## Option A: Hostinger VPS with Docker (simplest)

1. In hPanel, create a VPS with the **Ubuntu 24.04 with Docker** template.
2. Point your domain (e.g. `app.yourdomain.com`) to the VPS IP with an **A record** in DNS.
3. SSH in (`ssh root@your-vps-ip`) and upload the project (copy the zip with `scp`, or `git clone` your own private repo):

```bash
apt-get update && apt-get install -y unzip
mkdir -p /opt/bureau && cd /opt/bureau
unzip ~/bureau-os-source.zip -d .
cp .env.example .env
nano .env        # set BASE_URL=https://app.yourdomain.com, APP_SECRET, APP_NAME, SUPERADMIN_EMAILS, SMTP, etc.
nano deploy/Caddyfile   # replace app.example.com with your domain
docker compose up -d --build
```

4. Open `https://app.yourdomain.com`. Caddy gets the HTTPS certificate on its own.
5. Updates: replace the files and run `docker compose up -d --build` again. Data stays in the `bureau-data` volume.

## Option B: Hostinger VPS without Docker (Node + PM2 + Nginx)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs nginx certbot python3-certbot-nginx
npm install -g pm2
mkdir -p /opt/bureau && cd /opt/bureau && unzip ~/bureau-os-source.zip -d .
cp .env.example .env && nano .env
npm ci && npm run build
pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup
cp deploy/nginx.conf /etc/nginx/sites-available/bureau   # edit the domain inside
ln -s /etc/nginx/sites-available/bureau /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d app.yourdomain.com
```

## Option C: Hostinger Node.js web app (Business/Cloud hosting)

1. hPanel → Websites → Add website → Node.js app. Choose Node 22 or newer (22.13 at least).
2. Upload the project, set the start command to `npm run build && npm start` (or build locally and upload with `dist/`), and set the environment variables from `.env.example` in the panel.
3. Set `DATA_DIR` to a folder inside your home directory that persists between deploys.

Keep in mind the note above about the process sleeping.

## After it's live

- Sign in, then Settings → AI models: add a key (or set `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` on the server to include AI in your plans).
- Settings → Email: add SMTP so client emails come from the business's address. Hostinger Mail works: `smtp.hostinger.com`, port 465, SSL on.
- Sign-in buttons: see `docs/SIGN-IN.md`. Register the callback URLs with your real domain.
- Phone notifications: `npx web-push generate-vapid-keys`, put both keys in `.env`, restart.
- Backups: copy `DATA_DIR` (or the `bureau-data` Docker volume) daily. SQLite in WAL mode is safe to copy with `sqlite3 bureau.db ".backup backup.db"`.

## Sizing

One process handles many small businesses. The work is mostly waiting on the AI providers. `AGENT_CONCURRENCY` (default 4) sets how many agent jobs run at once across all customers; raise it on a bigger VPS.
