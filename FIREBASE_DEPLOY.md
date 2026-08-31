# UrMate — Firebase Deployment Guide

Complete reference for deploying Firestore rules and indexes to the
`urmate-ai` Firebase project. Keep this file in the repository.
It contains no secrets.

---

## Files Involved

| File | Purpose |
|------|---------|
| `firebase.json` | Tells the Firebase CLI which local files map to which Firebase services |
| `.firebaserc` | Pins the default Firebase project to `urmate-ai` |
| `firestore.rules` | Firestore security rules (deny all direct client access) |
| `firestore.indexes.json` | Composite indexes required by the backend queries |

---

## Prerequisites

### 1. Install the Firebase CLI

```bash
npm install -g firebase-tools
```

Verify:

```bash
firebase --version
# Expected: 13.x.x or later
```

### 2. Authenticate

```bash
firebase login
```

This opens a browser window. Sign in with the Google account that owns the
`urmate-ai` Firebase project.

### 3. Verify project linkage

```bash
firebase projects:list
```

Confirm `urmate-ai` appears in the list. The `.firebaserc` file already pins
this project as the default, so no `firebase use` command is needed.

---

## Deployment Commands

Run all commands from the `urmate/` project directory.

### Deploy everything at once (recommended)

```bash
firebase deploy --only firestore
```

This deploys both rules and indexes in a single operation.

### Deploy rules only

```bash
firebase deploy --only firestore:rules
```

### Deploy indexes only

```bash
firebase deploy --only firestore:indexes
```

---

## What Each Command Does

### Rules deployment

Uploads `firestore.rules` to Firebase. Takes effect within seconds.
The current rules deny **all** direct client-side access:

```
match /{document=**} {
  allow read, write: if false;
}
```

This is correct for UrMate. All data access goes through the Express backend
using the Firebase Admin SDK, which bypasses security rules by design.
The rules are a defence-in-depth layer preventing any direct browser-to-Firestore
connection.

### Index deployment

Uploads `firestore.indexes.json` to Firebase. **Index builds are asynchronous
— they take 2 to 10 minutes to complete after deployment.** The app will
throw a Firestore error on affected queries until building finishes.

Monitor build progress:
- Firebase Console → Firestore Database → Indexes tab
- Or run: `firebase firestore:indexes` to list current status

---

## Index Verification

Every Firestore query in the backend has been audited against the indexes
defined in `firestore.indexes.json`. The mapping is:

### `journals` collection

| Route | Query | Index required | Defined |
|-------|-------|---------------|---------|
| `GET /api/journal` | `where uid == x` + `orderBy createdAt DESC` | `uid ASC, createdAt DESC` | ✅ |
| `GET /api/summary` | `where uid == x` + `where date >= cutoff` + `orderBy date ASC` | `uid ASC, date ASC` | ✅ |

### `habits` collection

| Route | Query | Index required | Defined |
|-------|-------|---------------|---------|
| `GET /api/habits` | `where uid == x` + `orderBy date DESC` | `uid ASC, date DESC` | ✅ |
| `GET /api/summary` | `where uid == x` + `where date >= cutoff` + `orderBy date ASC` | `uid ASC, date ASC` | ✅ |

### `users/{uid}/chatMessages` subcollection

| Route | Query | Index required | Defined |
|-------|-------|---------------|---------|
| `GET /api/chat/history` | `orderBy createdAt ASC` + `limitToLast(40)` | Single-field (auto-created by Firestore) | ✅ |
| `pruneOldTurns` | `orderBy createdAt ASC` | Single-field (auto-created by Firestore) | ✅ |

> **Note on index 5 (`chatMessages`, `COLLECTION_GROUP`):**
> The `chatMessages` index in `firestore.indexes.json` uses
> `queryScope: "COLLECTION_GROUP"`. The actual queries run on
> `users/{uid}/chatMessages` as a subcollection, not a collection group.
> Single-field `orderBy` on a subcollection does **not** require a composite
> index — Firestore creates single-field indexes automatically.
> This index entry is harmless and retained as an explicit declaration,
> but it is not strictly required for the queries to succeed.

**Result: no missing indexes. All queries are covered.**

---

## Manual Firebase Console Steps

These cannot be done through the CLI and must be completed in the browser.

### Step 1 — Enable Authentication providers

URL: [Firebase Console → Authentication → Sign-in method](https://console.firebase.google.com/project/urmate-ai/authentication/providers)

Enable the following providers:

| Provider | Status needed |
|----------|--------------|
| Email/Password | **Enable** |
| Google | **Enable** — requires configuring a support email |
| Anonymous | **Enable** |

Steps for Google provider:
1. Click **Google** in the provider list
2. Toggle **Enable**
3. Set a **Project support email** (required by Google OAuth)
4. Click **Save**

### Step 2 — Add authorised domains for Google Sign-In

URL: [Firebase Console → Authentication → Settings → Authorised domains](https://console.firebase.google.com/project/urmate-ai/authentication/settings)

Add your production domain **after** deploying to Render:

| Domain to add | When |
|--------------|------|
| `your-service.onrender.com` | After first Render deploy |
| `localhost` | Already present by default |

> Without this step, Google Sign-In will fail in production with
> `auth/unauthorized-domain`.

### Step 3 — Verify Firestore is in Native mode

URL: [Firebase Console → Firestore Database](https://console.firebase.google.com/project/urmate-ai/firestore)

Firestore must be in **Native mode**, not Datastore mode.
If you have never opened Firestore for this project:
1. Click **Create database**
2. Select **Native mode**
3. Choose a region (e.g. `asia-southeast1` for Southeast Asia,
   `us-central` for US)
4. Click **Create**

> Region cannot be changed after creation. Choose the region closest to
> your Render server's region for lowest latency.

### Step 4 — (Optional) Set a Firestore budget alert

Firestore charges per read/write/delete operation after the free tier.
Setting a budget alert prevents unexpected costs:

Google Cloud Console → Billing → Budgets & alerts → Create budget

---

## Verifying Deployment

After running `firebase deploy --only firestore`:

### Verify rules

```bash
# Should print the current active rules
firebase firestore:rules
```

Or in the console: Firestore → Rules tab — confirm the rules show
`allow read, write: if false`.

### Verify indexes

```bash
firebase firestore:indexes
```

Look for all indexes in `READY` state. While building they show `BUILDING`.
A query against a `BUILDING` index returns a Firestore error — wait for
`READY` before testing.

Expected output when complete:

```
Collection Group    Query Scope       Fields
journals            COLLECTION        uid ASC, createdAt DESC       READY
journals            COLLECTION        uid ASC, date ASC             READY
habits              COLLECTION        uid ASC, date DESC            READY
habits              COLLECTION        uid ASC, date ASC             READY
chatMessages        COLLECTION_GROUP  createdAt ASC                 READY
```

---

## Full Deployment Order

For a first-time deployment, run in this order:

```bash
# 1. Install CLI (once)
npm install -g firebase-tools

# 2. Authenticate (once)
firebase login

# 3. Deploy Firestore rules and indexes
firebase deploy --only firestore

# 4. Wait for indexes to reach READY state (2–10 minutes)
firebase firestore:indexes

# 5. (Manual) Complete the Firebase Console steps above:
#    - Enable Auth providers
#    - Add Render domain to Authorised Domains

# 6. Deploy the Express backend to Render
#    (see DEPLOY.md for full Render instructions)
```

---

## Re-deploying After Changes

| What changed | Command |
|-------------|---------|
| `firestore.rules` | `firebase deploy --only firestore:rules` |
| `firestore.indexes.json` | `firebase deploy --only firestore:indexes` |
| Both | `firebase deploy --only firestore` |

> Adding a new index requires waiting for it to reach `READY` before
> the corresponding query will work in production. Removing an index
> takes effect immediately.
