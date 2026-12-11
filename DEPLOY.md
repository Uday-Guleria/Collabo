# Deploying Collabo on free tiers

Render (the app) + MongoDB Atlas (the database) + LiveKit Cloud (video) + an optional Gemini key (AI).
All four have free plans and none needs a credit card at the time of writing. The server serves the built
client itself, so there is one service to deploy and no CORS to configure.

## What "free" means here

| Service | What you get | What to expect |
|---|---|---|
| **Render** web service | 750 instance hours/month, HTTPS included | **Sleeps after 15 minutes without traffic; waking takes about a minute.** It may also restart at any time, and its disk is wiped on every restart/deploy (nothing important is stored there; boards, chat and images live in MongoDB). Render needs your code in a Git repository (GitHub, GitLab or Bitbucket). |
| **MongoDB Atlas** free cluster | 0.5 GB storage (including indexes), 500 connections, 100 operations/second | Data is not backed up for you unless you enable it; see Backups below. Atlas may pause clusters that sit idle for a long time. |
| **LiveKit Cloud** Build plan | 100 concurrent participants, 50 GB bandwidth, **5,000 participant-minutes/month, hard cap** | 5,000 minutes is about 4 people for 20 hours. When it runs out, meetings stop until next month. The app leaves a meeting you've been alone in for 10 minutes to save minutes. |
| **Gemini API** free tier | Limits set by Google | Quotas change; when it runs out the co-pilot says so and falls back to the built-in assistant. Google lists image output as paid-only, so images use the free Pollinations service by default. |

Check each provider's current terms before relying on them; free tiers change.

## Step by step

### 1. Put the code in a Git repository (you do this; Render pulls from it)

```bash
cd collabo
git init
git add .
git commit -m "Collabo"
# create an empty repo on GitHub, then:
git remote add origin https://github.com/<you>/collabo.git
git push -u origin main
```

`.gitignore` already keeps `.env`, `node_modules` and build output out of the repository. Never commit secrets.

### 2. MongoDB Atlas

1. Create an account at mongodb.com/atlas and a **free** cluster.
2. *Database Access* → add a database user with a strong password (letters and digits only avoids URL-encoding trouble).
3. *Network Access* → add `0.0.0.0/0`. Render's free tier has no fixed IP address, so Atlas can't be locked to one. The database password is what protects it.
4. *Connect* → *Drivers* → copy the connection string. Put the database name before the `?`:
   `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/collabo?retryWrites=true&w=majority`

### 3. LiveKit Cloud

1. Create a project at cloud.livekit.io (Build plan).
2. Copy the **WebSocket URL** (`wss://<project>.livekit.cloud`).
3. *Settings → Keys*: create an API key; copy the key and its secret.

### 4. Gemini (optional)

Create a key at aistudio.google.com/apikey. Skip it and the co-pilot uses the simple built-in assistant.

### 5. Render

1. dashboard.render.com → **New → Blueprint** → pick your repository. Render reads `render.yaml` and creates the `collabo` web service on the free plan.
2. When prompted, fill in:

| Variable | Value |
|---|---|
| `MONGODB_URI` | the Atlas connection string from step 2 |
| `LIVEKIT_URL` | `wss://<project>.livekit.cloud` |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | from step 3 |
| `GEMINI_API_KEY` | from step 4 (or leave empty) |

`JWT_SECRET` is generated for you. `NODE_ENV=production` is already set.
3. Wait for the first deploy (a few minutes). Render calls `/api/health`, which also checks the database connection.

Prefer not to use a Blueprint? Create a **Web Service** manually with: runtime *Node*, build command `npm ci --include=dev && npm run build`, start command `node server/server.js`, health check path `/api/health`, instance type *Free*, and the same environment variables.

### 6. Check that it really works

```bash
npm run smoke -- https://<your-service>.onrender.com
# add --ai to also spend one AI request checking the co-pilot
```

It waits for the service to wake, then checks the page and its security headers, sign-up and sign-in, creating a board, live sync over WebSockets, chat, the meeting token and the AI status, and deletes the test board. It leaves one throw-away account (`smoke-…@example.com`).

Then open the site in two browsers, sign up two accounts, and try a meeting. **If something looks broken, open the browser console first**: a blocked request there means a Content-Security-Policy rule needs adjusting (see `server/middleware/security.js`).

## Living with the free tier

- **Cold starts.** After 15 idle minutes the first visit takes about a minute (Render shows its own loading page). Open tabs reconnect on their own: the board, chat and unread counts resync after a wake.
- **Keeping it awake.** A free pinger (for example cron-job.org) hitting `/api/health` every 10 minutes avoids the sleep. One always-on service uses about 720 of the 750 monthly hours, but check Render's current policy on this before doing it.
- **Demo accounts.** `SEED_DEMO=true` creates three public accounts (`alex@`, `sarah@`, `david@collabo.dev`, password `password123`) and shows 1-click demo buttons. Anyone on the internet can then sign in as them and change the shared demo board, so use it only if you want a public sandbox. It is off by default.
- **Limits you can tune** (environment variables): `AI_MAX_IMAGES_PER_BOARD` (30), `AI_MAX_IMAGE_MB` (3), `AI_MAX_TOTAL_IMAGE_MB` (200: total image storage, to protect the 0.5 GB database), `RATE_LIMIT_API_PER_MIN` (300), `RATE_LIMIT_AUTH_PER_15MIN` (30), `RATE_LIMIT_LOGIN_FAILS` (8). Rate limits are kept in memory, which is correct for one server instance (the free plan is always one).

## Backups

Atlas's free cluster may not include automatic backups (check your cluster's *Backup* tab). Take your own:

```bash
mongodump --uri "<your MONGODB_URI>" --out backup-$(date +%F)
# restore:  mongorestore --uri "<your MONGODB_URI>" backup-2026-12-01
```

## Updating, rotating secrets, rolling back

- **Update:** `git push`; Render redeploys automatically (rollback to one of the last two deploys is in its dashboard).
- **Rotate `JWT_SECRET`:** change it in Render. Everyone is signed out and signs in again.
- **Rotate a LiveKit or Gemini key:** create a new one, update Render, delete the old one.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Page is blank, console shows "Refused to load…" | A CSP rule blocks something. Note the blocked URL and add it in `server/middleware/security.js`. |
| Deploy fails with "MONGODB_URI points at localhost" | `MONGODB_URI` is missing or still the local default. |
| "Could not connect to MongoDB" in the logs | Wrong password or unescaped special characters in the URI, or Atlas Network Access doesn't include `0.0.0.0/0`. |
| Meeting button says meetings aren't set up | `LIVEKIT_URL`, `LIVEKIT_API_KEY` or `LIVEKIT_API_SECRET` missing. |
| "Could not reach the meeting server" | `LIVEKIT_URL` must be the `wss://` project URL, with no path. |
| Meeting stops working mid-month | The 5,000-minute LiveKit cap was reached. |
| Mic/camera prompt never appears | The page must be on `https://` (Render provides this) and the browser permission not blocked. |
| Co-pilot answers say "built-in assistant" | No key set, or the reason is shown under the answer (quota, wrong model name…). Model names change; see `GEMINI_TEXT_MODEL` in `server/.env.example`. |
| Image generation fails or is slow | The free Pollinations service is busy or rate-limited. Try again, or switch provider (`AI_IMAGE_PROVIDER`). |
| "Too many failed sign-in attempts" | The login lockout (8 failures per email and address per 15 minutes). Wait, or restart the service to clear it. |
| Images missing after a long time | Image storage is capped to protect the free database; delete unused boards or raise the caps if your plan allows. |

## What is not covered

Email verification, password reset, account deletion, and automatic backups. Sign-in tokens last 7 days and are kept in the browser's local storage, which is simple but means any script injection bug would expose them; the strict Content-Security-Policy is the main defence. The rate limiter and AI quotas reset whenever the service restarts.
