# UrMate — Render Deployment Guide

Complete reference for deploying UrMate to [Render](https://render.com).
Keep this file in the repository. It contains no secrets — only instructions.

---

## 1. Render Service Type

**Web Service**

UrMate is a Node.js/Express server that handles both the API and static
frontend from a single process. It is not a static site, background worker,
or cron job.

---

## 2. Repository Setup

Push the `urmate/` folder as the root of your GitHub repository, or connect
the full repository and set the Root Directory (see below).

**If your repo root is the `urmate/` folder:**
- Root Directory: *(leave blank)*

**If your repo root is the parent `Journalism Chatbot/` folder:**
- Root Directory: `urmate`

---

## 3. Build & Start Commands

| Setting | Value |
|---------|-------|
| **Build Command** | `npm install` |
| **Start Command** | `npm start` |

`npm start` resolves to `node index.js` as declared in `package.json`.
There is no compile or bundle step — the frontend is plain HTML/CSS/JS
served directly by Express from the `public/` directory.

---

## 4. Runtime Version

| Setting | Value |
|---------|-------|
| **Runtime** | Node |
| **Version** | `20` (or `22`) |

`package.json` declares `"engines": { "node": ">=18.0.0" }`.
Render will honour this. Choose Node 20 (LTS) or 22 in the Render dashboard
under **Settings → Runtime**.

---

## 5. Environment Variables

Enter every variable below under **Environment → Environment Variables** in
your Render Web Service dashboard. Do **not** put real values in any file
that is committed to the repository.

---

### 5a. Variables Render provides automatically

These are injected by Render at runtime. Do **not** set them manually.

| Variable | What Render provides |
|----------|----------------------|
| `PORT` | The port Render expects your server to listen on. The server reads `process.env.PORT \|\| 3000`, so this is handled automatically. |

---

### 5b. Variables you must set manually

#### Server

| Variable | Value to set | Notes |
|----------|-------------|-------|
| `NODE_ENV` | `production` | Enables production mode: stricter validation, combined-format logs, generic error messages sent to clients. **Required.** |
| `ALLOWED_ORIGIN` | `https://your-service.onrender.com` | The public URL Render assigns to your service. Set this **after** your first deploy when you know the URL. Must match exactly what users type in the browser — include `https://`, no trailing slash. |

---

#### Google Gemini

Where to find it: [Google AI Studio](https://aistudio.google.com/app/apikey)
→ **Get API key** → Copy the key.

| Variable | Where to find it |
|----------|-----------------|
| `GEMINI_API_KEY` | Google AI Studio → API keys |

---

#### Firebase — Admin SDK (backend)

These three values come from the **service account JSON file** you downloaded
from Firebase Console. Do not upload the JSON file to Render — paste the
individual fields instead.

**Where to find the JSON file:**
Firebase Console → Project Settings → Service Accounts →
**Generate new private key** → Download JSON

Open the downloaded JSON file in a text editor and copy each field:

| Variable | JSON field name | Example shape |
|----------|----------------|---------------|
| `FIREBASE_PROJECT_ID` | `project_id` | `urmate-ai` |
| `FIREBASE_CLIENT_EMAIL` | `client_email` | `firebase-adminsdk-xxxxx@urmate-ai.iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | `private_key` | `-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----\n` |

> **FIREBASE_PRIVATE_KEY — important:**
> The `private_key` value in the JSON file contains real newline characters.
> When you paste it into Render's dashboard, Render stores it with literal
> `\n` sequences. The application normalises them back to real newlines
> automatically at startup — you do not need to do anything special.
> Paste the full value exactly as it appears in the JSON file, including
> the `-----BEGIN` and `-----END` lines.

---

#### Firebase — Web SDK (frontend, already in source code)

The values below are already hard-coded in `public/firebase-config.js` which
is committed to the repository. **You do not need to set these in Render.**
They are listed here for reference only.

| Config key | Value (already in code) | Notes |
|------------|------------------------|-------|
| `apiKey` | `AIzaSyConNtnYxq7oHD6ffD21zb5yZXvDaEIZnA` | Firebase Web API key — public by design |
| `authDomain` | `urmate-ai.firebaseapp.com` | Firebase Auth domain |
| `projectId` | `urmate-ai` | Firebase project ID |
| `storageBucket` | `urmate-ai.firebasestorage.app` | Storage bucket |
| `messagingSenderId` | `557146073989` | FCM sender ID |
| `appId` | `1:557146073989:web:98fca94cdf366698e872ec` | Web app ID |

---

### Complete environment variable checklist for Render dashboard

Copy this list into Render. Replace placeholder values with real ones.

```
NODE_ENV=production
ALLOWED_ORIGIN=https://your-service.onrender.com
GEMINI_API_KEY=<from Google AI Studio>
FIREBASE_PROJECT_ID=<project_id from service account JSON>
FIREBASE_CLIENT_EMAIL=<client_email from service account JSON>
FIREBASE_PRIVATE_KEY=<private_key from service account JSON>
```

---

## 6. Firestore Indexes

Before the app is usable in production, deploy the Firestore composite
indexes defined in `firestore.indexes.json`. Without them the journal,
habits history, and weekly summary queries will fail with a Firestore error.

```bash
# Run once from the urmate/ directory, after installing Firebase CLI
npx firebase deploy --only firestore:indexes
```

If you have not set up the Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use urmate-ai
firebase deploy --only firestore:indexes
```

---

## 7. Firebase Console — Authorised Domains

Google Sign-In will fail unless your Render domain is added to Firebase's
allowed list.

1. Go to [Firebase Console](https://console.firebase.google.com) →
   select project `urmate-ai`
2. Authentication → Settings → **Authorised domains**
3. Click **Add domain**
4. Enter your Render URL: `your-service.onrender.com` (no `https://`)
5. Save

---

## 8. Post-Deployment Checklist

Run through every item below after your first successful deploy.

### Server health

- [ ] Render build log shows `npm install` completing without errors
- [ ] Render deploy log shows `UrMate running at http://localhost:XXXX [production]`
- [ ] Visiting `https://your-service.onrender.com` loads the UrMate auth screen
- [ ] No `❌ Missing required environment variables` error in Render logs

### Authentication

- [ ] Email/password sign-up creates a new account
- [ ] Email/password sign-in works for an existing account
- [ ] "Forgot password" sends a reset email
- [ ] Google Sign-In opens the OAuth popup and completes successfully
  - If it fails with `auth/unauthorized-domain`: the Render domain is not
    yet in Firebase → Authorised Domains (see step 7 above)
- [ ] Guest / anonymous sign-in works
- [ ] Sign-out returns to the auth screen and clears the session

### API endpoints

- [ ] Chat: send a message, receive an AI reply
- [ ] Journal: save an entry, confirm it appears in Past Entries with a mood badge and AI summary
- [ ] Habits: check items, save, confirm they appear in Recent History
- [ ] Weekly Summary: generate a summary after adding at least one journal entry

### PWA

- [ ] Chrome DevTools → Application → Manifest shows all fields without errors
- [ ] Service worker is registered and shows as active
- [ ] On mobile Chrome, "Add to Home Screen" prompt appears or is available via browser menu
- [ ] Loading the app with DevTools Network set to Offline shows the offline fallback page

### Security

- [ ] Visiting `https://your-service.onrender.com/api/chat` directly returns
  `401 Unauthorized` (not a stack trace or raw error)
- [ ] Response headers include `Content-Security-Policy` and `X-Frame-Options`
  (visible in DevTools → Network → any response → Headers)
- [ ] `ALLOWED_ORIGIN` is set to the Render URL — CORS blocks requests from
  other origins

### Performance (optional but recommended)

- [ ] Run Lighthouse in Chrome DevTools against the production URL
- [ ] PWA score ≥ 90
- [ ] Performance score ≥ 70 on mobile (Render free tier is single-region;
  first load on cold start may be slower)

---

## 9. Render Free Tier Notes

- **Cold starts:** Free tier services spin down after 15 minutes of inactivity.
  The first request after a spin-down takes 30–60 seconds. Upgrade to the
  Starter plan ($7/month) to keep the service always-on.
- **Ephemeral filesystem:** Nothing written to disk persists between deploys
  or restarts. All data goes through Firestore — no local files are used in
  production.
- **Automatic deploys:** Render redeploys automatically on every push to the
  connected branch. If you want manual control, disable this under
  **Settings → Auto-Deploy**.
- **Custom domain:** Settings → Custom Domains → Add your domain. Update
  `ALLOWED_ORIGIN` to the new domain, and add the new domain to Firebase
  Authorised Domains.

---

## 10. Quick Reference

```
Service type    : Web Service
Root directory  : urmate  (or blank if repo root is urmate/)
Build command   : npm install
Start command   : npm start
Node version    : 20
Region          : Choose closest to your users (e.g. Singapore for SEA)

Required env vars (set in Render dashboard):
  NODE_ENV                = production
  ALLOWED_ORIGIN          = https://<your-service>.onrender.com
  GEMINI_API_KEY          = <Google AI Studio>
  FIREBASE_PROJECT_ID     = <service account JSON → project_id>
  FIREBASE_CLIENT_EMAIL   = <service account JSON → client_email>
  FIREBASE_PRIVATE_KEY    = <service account JSON → private_key>

Auto-provided by Render (do not set):
  PORT
```
