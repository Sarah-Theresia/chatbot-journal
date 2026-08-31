/**
 * middleware/auth.js
 *
 * Firebase ID Token verification middleware.
 *
 * Reads the Authorization: Bearer <token> header, verifies the JWT using
 * the Firebase Admin SDK, and attaches the decoded payload to req.user.
 *
 * This is the ONLY authentication mechanism in this application.
 * No separate JWT library is used — verification is delegated entirely to
 * admin.auth().verifyIdToken(), which validates the token's signature,
 * expiry, and audience against this Firebase project.
 *
 * On success: calls next() with req.user = { uid, email, ... }
 * On failure: returns 401 immediately — the route handler never runs.
 */

"use strict";

const { getAuth } = require("firebase-admin/auth");
const logger      = require("../lib/logger");

async function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized. Please sign in." });
  }

  const idToken = authHeader.split("Bearer ")[1];

  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    req.user = decoded; // { uid, email, name, iat, exp, ... }
    next();
  } catch (err) {
    logger.warn("Token verification failed:", err.message);
    return res.status(401).json({ error: "Unauthorized. Invalid or expired session." });
  }
}

module.exports = { verifyToken };
