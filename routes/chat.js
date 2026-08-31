/**
 * routes/chat.js
 *
 * GET  /api/chat/history  — restore conversation for the authenticated user
 * POST /api/chat          — send a message, get a Gemini reply
 */

"use strict";

const express    = require("express");
const rateLimit  = require("express-rate-limit");
const { verifyToken }          = require("../middleware/auth");
const { geminiChat }           = require("../lib/gemini");
const { loadChatHistory, getOrLoadChatHistory, appendChatTurns } = require("../lib/chat");
const { sanitizeInput }        = require("../lib/utils");
const logger                   = require("../lib/logger");

const chatLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Chat rate limit reached. Please wait a few minutes." },
});

function createChatRouter(db) {
  const router = express.Router();

  // GET /api/chat/history
  router.get("/history", verifyToken, async (req, res, next) => {
    try {
      const history = await loadChatHistory(db, req.user.uid);
      res.json({ messages: history });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/chat
  // In-flight deduplication per user: if the same uid already has a pending
  // chat request, reject immediately rather than queueing a second Gemini call.
  const pendingChats = new Set();

  router.post("/", chatLimiter, verifyToken, async (req, res, next) => {
    const message = sanitizeInput(req.body.message);
    if (!message) return res.status(400).json({ error: "Message is required." });

    const uid = req.user.uid;

    // Deduplicate: one concurrent Gemini chat call per user
    if (pendingChats.has(uid)) {
      return res.status(429).json({ error: "Previous message still processing. Please wait." });
    }
    pendingChats.add(uid);

    try {
      const history = await getOrLoadChatHistory(db, uid);

      const geminiHistory = history.map((h) => ({
        role:  h.role,
        parts: [{ text: h.text }],
      }));

      const result = await geminiChat(
        geminiHistory,
        message,
        { endpoint: "POST /api/chat", uid }
      );

      // Quota exhausted — return graceful message without saving to history
      if (result.isQuotaError) {
        return res.status(429).json({
          error:     result.text,
          retrySecs: result.retrySecs,
        });
      }

      await appendChatTurns(db, uid, message, result.text);
      res.json({ reply: result.text });

    } catch (err) {
      logger.error("Chat error for uid", uid, ":", err.message);
      next(err);
    } finally {
      pendingChats.delete(uid);
    }
  });

  return router;
}

module.exports = { createChatRouter };
