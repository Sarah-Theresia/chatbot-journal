/**
 * config.js
 *
 * Single source of truth for all environment-based configuration.
 * Validates required variables at startup so the server refuses to start
 * with a clear error rather than failing silently on the first request.
 *
 * Every other module imports from here instead of reading process.env directly.
 *
 * ── Firebase credential strategy ─────────────────────────────────────────────
 * Development  → FIREBASE_SERVICE_ACCOUNT_PATH points to the local SA JSON file.
 * Production   → Three individual env vars (PROJECT_ID, CLIENT_EMAIL, PRIVATE_KEY)
 *               are used instead. Render (and most cloud platforms) cannot host
 *               uploaded files, so the JSON file approach does not work there.
 *
 * FIREBASE_PRIVATE_KEY normalisation:
 *   When an env var containing newlines is stored in Render (or any 12-factor
 *   platform), the literal characters \n replace real newline characters.
 *   The PEM key block that the Firebase Admin SDK expects uses real newlines.
 *   We normalise once here so index.js always receives a ready-to-use value.
 */

"use strict";

const isProd = process.env.NODE_ENV === "production";

// Variables required in every environment.
const REQUIRED = ["GEMINI_API_KEY"];

if (isProd) {
  // In production, credentials come from individual env vars — no JSON file.
  // ALLOWED_ORIGIN must also be set so CORS is not left on the localhost default.
  REQUIRED.push(
    "ALLOWED_ORIGIN",
    "FIREBASE_PROJECT_ID",
    "FIREBASE_CLIENT_EMAIL",
    "FIREBASE_PRIVATE_KEY"
  );
} else {
  // In development, a local service account JSON file is used instead.
  REQUIRED.push("FIREBASE_SERVICE_ACCOUNT_PATH");
}

const missing = REQUIRED.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`❌ Missing required environment variables: ${missing.join(", ")}`);
  console.error("   Check your .env file and try again.");
  process.exit(1);
}

const config = Object.freeze({
  // Server
  port:   parseInt(process.env.PORT, 10) || 3000,
  isDev:  !isProd,

  // CORS — restrict to known frontend origin.
  // Production requires ALLOWED_ORIGIN to be set explicitly (enforced above).
  // Development falls back to localhost for ease of local setup.
  allowedOrigin: process.env.ALLOWED_ORIGIN || "http://localhost:3000",

  // Google Gemini
  geminiApiKey: process.env.GEMINI_API_KEY,

  // Firebase Admin SDK — development (file-based)
  firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,

  // Firebase Admin SDK — production (inline credentials)
  // FIREBASE_PRIVATE_KEY: Render stores multi-line env vars with literal \n
  // sequences. Replace them with real newlines so the PEM block is valid.
  firebaseProjectId:   process.env.FIREBASE_PROJECT_ID,
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  firebasePrivateKey:  process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    : undefined,
});

module.exports = config;
