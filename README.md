# Autobrazing Leakage Board — setup guide

**Your apps:** GitHub (code) → Render (backend) + MongoDB Atlas (data and photos) + Netlify (phone app and display) + UptimeRobot / cron-job.org (keep Render awake).

```
Phone app (Netlify) ──► Backend API (Render) ──► MongoDB Atlas
Display link (Netlify) ─┘          └──► Resend (email with the display link)
UptimeRobot / cron-job.org ──► pings Render /health every 5 min
```

## Folder contents
```
backend/    server.js, package.json   → deployed on Render
frontend/   index.html, app.js        → phone app (sign-in, daily entry, saved days, brazers, settings)
            display.html, display.js  → slideshow:  display.html?shop=Assembly
            common.js, config.js      ← put your Render URL in config.js
            manifest.webmanifest, sw.js, icon-*.png  → installable on the phone
netlify.toml   tells Netlify to publish the frontend folder
render.yaml    optional one-click Render setup
```

---

## Step 1 — MongoDB (nothing to do in Atlas)
Use the same cluster and user as your Fire Safety app:
1. Render → your **Fire Safety backend** → **Environment** → copy the value of `MONGO_URI`.
2. You'll paste it **unchanged** into the new service in Step 3.

The app always uses its own database, **`leakage_board`**, whatever name is in the string, so it won't mix with Fire Safety or Fire QR data. MongoDB creates the database on the first start.

## Step 2 — GitHub
1. Create a new repository, e.g. `leakage-board` (Private is fine).
2. Use **Add file → Upload files** and drag in **everything in this folder**: `backend`, `frontend`, `netlify.toml`, `render.yaml`, `.gitignore`, `README.md`. Then **Commit**.

## Step 3 — Render (backend)
1. render.com → **New → Web Service** → connect GitHub and pick the repo.
2. Fill in these settings:

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Instance type | **Free** |

3. **Environment → Add** these variables:

| Key | Value |
|---|---|
| `MONGO_URI` | copied from the Fire Safety service (Step 1), pasted as-is |
| `JWT_SECRET` | any long random text, e.g. 40 random letters and digits |
| `FRONTEND_URL` | your Netlify address from Step 4, e.g. `https://jhajjar-leakage.netlify.app` (no `/` at the end) |
| `RESEND_API_KEY` | from Step 5 |
| `MAIL_TO` | company Outlook address (comma-separate several) |
| `MAIL_FROM` | `Leakage Board <onboarding@resend.dev>` (or your verified domain address) |
| `ALLOW_SIGNUP` | `true` for now. Set it to `false` after everyone has an account |
| `PLANT` | `Jhajjar II` |

4. Click **Deploy**. When it's done, open `https://YOUR-SERVICE.onrender.com/api/health`. It should show `"db":true` and `"database":"leakage_board"`.
5. Copy that Render address (without `/health`).

## Step 4 — Netlify (phone app and display)
1. Open `frontend/config.js` on GitHub (✏️ edit). Set `API_URL` to your Render address, then **Commit**.
2. Netlify → **Add new site → Import an existing project → GitHub** and pick the repo. `netlify.toml` already holds the settings, so click **Deploy**.
3. **Site configuration → Change site name**, e.g. `jhajjar-leakage`.
4. Go back to Render and set `FRONTEND_URL` to this Netlify address, then save. Render redeploys by itself.

## Step 5 — Resend (email)
1. Reuse the `RESEND_API_KEY` from your Fire Safety service. Your domain is already verified, so set `MAIL_FROM` to e.g. `Leakage Board <alerts@dailysafetycheck.app>`.
2. Pick one way to send:
   - **Quick:** `onboarding@resend.dev` can only send to the email you signed up to Resend with. So sign up with the company Outlook address that should receive the link.
   - **Proper:** **Domains → Add domain**, add the DNS records, then use e.g. `leakage@yourdomain.com` as `MAIL_FROM` and send to any address.

## Step 6 — Keep Render awake (UptimeRobot + cron-job.org)
Render's free plan sleeps after 15 minutes with no visits. The first visit after that takes about 50 seconds.
- **UptimeRobot:** **New monitor → HTTP(s)**:
  - URL `https://YOUR-SERVICE.onrender.com/health`
  - Interval **5 minutes**
- **cron-job.org** (a backup): **Create cronjob**:
  - same `/health` URL
  - **every 10 minutes**

## Step 7 — Phone
1. Open your Netlify address in **Chrome**.
2. Tap **⋮ → Install app / Add to Home screen**.
3. **Sign up**, then go to **Settings → Send a test email** and check your Outlook inbox.
4. After everyone has an account, set `ALLOW_SIGNUP` = `false` in Render.

## Brazer photos
- **One person:** go to **Brazers → + Add brazer** or **Edit**.
- **Bulk:** name each file after the brazer (`Anju.jpg`, `Neeraj Kumar.jpg`), then go to **Brazers → Bulk upload** and select them all.
  - If the name exists, that brazer's photo is replaced.
  - If not, a new brazer is created (untick the box to skip unknown names).
  - Capital or small letters don't matter. `_` counts as a space.

## Daily use
1. **Daily entry**, in 5 steps:
   1. Total
   2. Split by type
   3. Process day/night split
   4. Photos (optional, one section per person, + to add more)
   5. Save
2. **On Save:**
   - the day is stored in MongoDB
   - the display link is emailed to `MAIL_TO`
   - the slideshow opens after 3 seconds
3. **Display screen:** open `https://YOUR-SITE.netlify.app/display.html?shop=Assembly` and press **Full screen**.
   - It checks for new entries every 15 seconds, and changes date and month on its own.
   - **− / +** changes the seconds per slide on that screen.
   - The colour circles change the theme.
   - The top bar hides after 5 seconds.
   - The default slide time for all screens is in **Settings**.
4. **Forgot password:** tap **Forgot password?** on the sign-in screen. The reset link is emailed and works for 1 hour.

## Good to know
- **Company network:** the display PC must be able to open `*.netlify.app` and `*.onrender.com`. If they're blocked, ask IT to allow them.
- **Space:** MongoDB free M0 = 512 MB. Photos are shrunk on the phone to about 150–250 KB, which is roughly 2,000+ photos.
- **Code changes:** edit on GitHub, and Render and Netlify both redeploy automatically.
