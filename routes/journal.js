/**
 * routes/journal.js
 *
 * POST /api/journal  — save a new journal entry with AI summary
 * GET  /api/journal  — retrieve all entries for the authenticated user
 *
 * API contracts are unchanged. Firestore collection structure is unchanged.
 */

"use strict";

const express         = require("express");
const { FieldValue }  = require("firebase-admin/firestore");
const { verifyToken } = require("../middleware/auth");
const { geminiGenerate } = require("../lib/gemini");
const { sanitizeInput, detectMood, getTodayDate } = require("../lib/utils");
const logger             = require("../lib/logger");

function createJournalRouter(db) {
  const router      = express.Router();
  const journalsCol = db.collection("journals");

  // POST /api/journal
  // Detects mood, generates an AI summary, and saves the entry to Firestore.
  // getTodayDate() is called once and reused to prevent a clock-tick mismatch
  // between the stored document and the response body.
  router.post("/", verifyToken, async (req, res, next) => {
    const entry = sanitizeInput(req.body.entry);
    if (!entry) return res.status(400).json({ error: "Journal entry text is required." });

    const uid   = req.user.uid;
    const mood  = detectMood(entry);
    const today = getTodayDate(); // captured once — used for both write and response

    let summary = "";
    try {
      const prompt = `The user wrote this journal entry: "${entry}"\n\nWrite a brief, empathetic one-sentence summary of what the user experienced or felt. Do not use first person ("I").`;
      const result = await geminiGenerate(prompt, { endpoint: "POST /api/journal", uid });
      // If quota is exhausted, use fallback text silently — entry still saves
      summary = result.isQuotaError ? "A personal reflection was recorded." : result.text;
    } catch (err) {
      logger.error("Journal summary generation failed:", err.message);
      summary = "A personal reflection was recorded.";
    }

    try {
      const docRef = await journalsCol.add({
        uid,
        date:      today,
        mood,
        entry,
        summary,
        createdAt: FieldValue.serverTimestamp(),
      });

      res.json({ success: true, entry: { id: docRef.id, date: today, mood, entry, summary } });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/journal
  // Returns all entries for this user, newest first.
  router.get("/", verifyToken, async (req, res, next) => {
    try {
      const snapshot = await journalsCol
        .where("uid", "==", req.user.uid)
        .orderBy("createdAt", "desc")
        .get();

      const journals = snapshot.docs.map((doc) => ({
        id:      doc.id,
        date:    doc.data().date,
        mood:    doc.data().mood,
        entry:   doc.data().entry,
        summary: doc.data().summary,
      }));

      res.json(journals);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createJournalRouter };
