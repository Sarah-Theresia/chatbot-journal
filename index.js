/**
 * index.js
 *
 * Application entry point.
 * Responsibilities: load config, initialise Firebase, wire up Express
 * middleware and routers, start the HTTP server, handle graceful shutdown.
 *
 * Application logic lives in routes/ and lib/. This file stays thin.
 */

"use strict";

require("dotenv").config();

const config = require("./config"); // validates env vars — exits on missing keys

const express    = require("express");
const helmet     = require("helmet");
const cors       = require("cors");
const rateLimit  = require("express-rate-limit");
const morgan     = require("morgan");
const path       = require("path");
const admin      = require("firebase-admin");
const { getFirestore } = require("firebase-admin/firestore");
const logger     = require("./lib/logger");

// ── Firebase init ─────────────────────────────────────────────────────────────
// Development: load credentials from the local service account JSON file.
// Production:  use inline env vars — Render has no persistent filesystem,
//              so uploading a JSON key file is not possible.
//              config.firebasePrivateKey is already normalised (\\n → \n)
//              by config.js so the PEM block is valid for the Admin SDK.
if (config.isDev) {
  admin.initializeApp({
    credential: admin.cert(require(path.resolve(config.firebaseServiceAccountPath))),
  });
} else {
  admin.initializeApp({
    credential: admin.cert({
      projectId:   config.firebaseProjectId,
      clientEmail: config.firebaseClientEmail,
      privateKey:  config.firebasePrivateKey,
    }),
  });
}
const db = getFirestore();

// ── Route factories (db injected so routes are free of global state) ──────────
const { createChatRouter }    = require("./routes/chat");
const { createJournalRouter } = require("./routes/journal");
const { createHabitsRouter }  = require("./routes/habits");

// ── Express app ───────────────────────────────────────────────────────────────
const app = express();

// Security headers
//
// CSP is configured to permit all origins required by:
//   1. Firebase Authentication (Email/Password, Anonymous, Google)
//   2. Firebase Firestore
//   3. Google Gemini API
//   4. Google Fonts (UI typography)
//
// Every origin is documented with its purpose below.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      // Default fallback — restrict to same origin unless explicitly overridden below.
      defaultSrc: ["'self'"],

      // Scripts allowed to execute:
      //   'self'                    — our own public/ JS files
      //   https://www.gstatic.com   — Firebase Auth SDK (firebase-app.js, firebase-auth.js)
      //   https://ssl.gstatic.com   — Supplementary Google auth scripts loaded during OAuth flow
      //   https://apis.google.com   — Google Platform Library (api.js) required by signInWithPopup()
      scriptSrc: [
        "'self'",
        "https://www.gstatic.com",
        "https://ssl.gstatic.com",
        "https://apis.google.com",
      ],

      // Outbound connections (fetch/XHR/WebSocket) allowed:
      //   'self'                                    — backend API calls
      //   https://www.gstatic.com                   — Firebase SDK internal requests
      //   https://identitytoolkit.googleapis.com    — Firebase Auth REST API (sign-in, sign-up, token ops)
      //   https://securetoken.googleapis.com         — Firebase token refresh endpoint
      //   https://www.googleapis.com                 — General Google APIs used by Firebase
      //   https://apis.google.com                    — Google Platform Library API calls
      //   https://accounts.google.com                — Google OAuth token exchange during Google Sign-In
      //   https://oauth2.googleapis.com              — OAuth 2.0 token endpoint (Google credential exchange)
      //   https://generativelanguage.googleapis.com  — Gemini AI API (chat, journal summaries, weekly summary)
      //   https://firestore.googleapis.com           — Firestore database reads and writes
      connectSrc: [
        "'self'",
        "https://www.gstatic.com",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://www.googleapis.com",
        "https://apis.google.com",
        "https://accounts.google.com",
        "https://oauth2.googleapis.com",
        "https://generativelanguage.googleapis.com",
        "https://firestore.googleapis.com",
      ],

      // Frames and popups allowed to be opened or embedded:
      //   'self'                              — same-origin iframes
      //   config.allowedOrigin                — auth handler iframe for the configured origin
      //                                         (localhost:3000 in dev, production URL in prod)
      //   https://urmate-ai.firebaseapp.com   — Firebase Auth helper iframe (production)
      //   https://urmate-ai.web.app           — Firebase Hosting alternate domain (production)
      //   https://accounts.google.com         — Google OAuth consent screen / account picker popup
      frameSrc: [
        "'self'",
        config.allowedOrigin,
        "https://urmate-ai.firebaseapp.com",
        "https://urmate-ai.web.app",
        "https://accounts.google.com",
      ],

      // Fonts: allow Google Fonts CDN (used for Inter typeface in the UI)
      fontSrc:   ["'self'", "https:", "data:"],

      // Styles: 'unsafe-inline' is required for Google Fonts inline style injection.
      // No safer alternative exists without a full build pipeline for style hashing.
      styleSrc:  ["'self'", "https:", "'unsafe-inline'"],

      // Images: allow data URIs (favicons, base64 assets) and HTTPS images.
      // https://*.googleusercontent.com is required for Google profile pictures
      // loaded after Google Sign-In completes.
      imgSrc:    ["'self'", "data:", "https:", "https://*.googleusercontent.com"],

      // Disallow all plugins (<object>, <embed>)
      objectSrc: ["'none'"],

      // Restrict <base> tag to same origin — prevents base-tag injection attacks
      baseUri:   ["'self'"],

      // Forms can only submit to same origin
      formAction: ["'self'"],

      // Prevent this page from being embedded in iframes on other origins
      frameAncestors: ["'self'"],
    },
  },
}));

// HTTP request logging — "dev" format in development, "combined" in production
app.use(morgan(config.isDev ? "dev" : "combined"));

// CORS — restricted to the configured frontend origin
app.use(cors({
  origin: config.allowedOrigin,
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

// Body parser — 16kb limit prevents large-payload abuse
app.use(express.json({ limit: "16kb" }));

// General rate limiter — protects all routes (100 req / 15 min per IP)
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down and try again later." },
}));

// Serve frontend static files
app.use(express.static(path.join(__dirname, "public")));

// ── Health check ──────────────────────────────────────────────────────────────
// Unauthenticated. Returns only safe, non-sensitive runtime values.
// Used by Render's health check and external uptime monitors.
app.get("/health", (req, res) => {
  res.json({
    status:      "ok",
    environment: process.env.NODE_ENV,
    uptime:      process.uptime(),
  });
});

// ── API routers ───────────────────────────────────────────────────────────────
// createHabitsRouter handles /api/habits (GET/POST) and /api/habits/summary.
// We also add /api/summary as an alias so the existing frontend path still works.
const habitsRouter = createHabitsRouter(db);
app.use("/api/chat",    createChatRouter(db));
app.use("/api/journal", createJournalRouter(db));
app.use("/api/habits",  habitsRouter);

// /api/summary aliases /api/habits/summary — preserves the original API contract.
app.use("/api/summary", (req, res, next) => {
  req.url = "/summary";
  habitsRouter(req, res, next);
});

// ── Central error handler ─────────────────────────────────────────────────────
// Must have 4 parameters for Express to recognise it as an error handler.
// Logs full stack in dev, generic message in production.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (config.isDev) {
    logger.error(err.stack);
  } else {
    logger.error(err.message);
  }
  const status  = err.status || err.statusCode || 500;
  const message = config.isDev ? err.message : "Something went wrong. Please try again.";
  res.status(status).json({ error: message });
});

// ── Start server ──────────────────────────────────────────────────────────────
const server = app.listen(config.port, () => {
  logger.info(`UrMate running at http://localhost:${config.port} [${config.isDev ? "development" : "production"}]`);
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
// Allows in-flight requests to finish before the process exits.
// Cloud platforms (Render, Fly, Cloud Run) send SIGTERM to stop containers.
function shutdown(signal) {
  logger.info(`${signal} received — shutting down gracefully`);
  server.close(() => {
    logger.info("All connections closed. Exiting.");
    process.exit(0);
  });

  // Force exit after 10 seconds if connections don't drain
  setTimeout(() => {
    logger.warn("Forced exit after timeout");
    process.exit(1);
  }, 10_000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT",  () => shutdown("SIGINT"));
