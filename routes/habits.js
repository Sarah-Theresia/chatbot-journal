/**
 * routes/habits.js
 *
 * POST /api/habits   — save (or overwrite) today's habit record
 * GET  /api/habits   — retrieve all habit records for the authenticated user
 * GET  /api/summary  — generate a weekly AI growth summary
 *
 * API contracts are unchanged. Firestore document structure is unchanged.
 * ALLOWED_HABITS is defined at module scope — not recreated per request.
 */

"use strict";

const express         = require("express");
const { verifyToken } = require("../middleware/auth");
const { geminiGenerate } = require("../lib/gemini");
const { getTodayDate, getWeekAgoDate } = require("../lib/utils");
const logger          = require("../lib/logger");

// Defined once at module load — never changes at runtime.
const ALLOWED_HABITS = ["study", "exercise", "reading", "meditation", "sleep"];

function createHabitsRouter(db) {
  const router    = express.Router();
  const habitsCol = db.collection("habits");
  const journalsCol = db.collection("journals");

  // POST /api/habits
  // Document ID is "{uid}_{date}" — natural upsert, one record per user per day.
  // Only whitelisted habit keys are stored; any extra fields are silently dropped.
  router.post("/", verifyToken, async (req, res, next) => {
    const { habits } = req.body;
    if (!habits || typeof habits !== "object" || Array.isArray(habits)) {
      return res.status(400).json({ error: "Habits object is required." });
    }

    const sanitizedHabits = {};
    ALLOWED_HABITS.forEach((key) => { sanitizedHabits[key] = habits[key] === true; });

    const uid    = req.user.uid;
    const today  = getTodayDate();
    const record = { uid, date: today, habits: sanitizedHabits };

    try {
      await habitsCol.doc(`${uid}_${today}`).set(record);
      res.json({ success: true, record: { date: today, habits: sanitizedHabits } });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/habits
  // Returns all habit records for this user, newest first.
  router.get("/", verifyToken, async (req, res, next) => {
    try {
      const snapshot = await habitsCol
        .where("uid", "==", req.user.uid)
        .orderBy("date", "desc")
        .get();

      const records = snapshot.docs.map((doc) => ({
        date:   doc.data().date,
        habits: doc.data().habits,
      }));

      res.json(records);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/summary
  // Fetches the past 7 days of journals and habits in parallel, then asks
  // Gemini to produce a personalised weekly growth summary.
  router.get("/summary", verifyToken, async (req, res, next) => {
    const uid    = req.user.uid;
    const cutoff = getWeekAgoDate();

    try {
      const [journalSnap, habitsSnap] = await Promise.all([
        journalsCol
          .where("uid",  "==", uid)
          .where("date", ">=", cutoff)
          .orderBy("date", "asc")
          .get(),
        habitsCol
          .where("uid",  "==", uid)
          .where("date", ">=", cutoff)
          .orderBy("date", "asc")
          .get(),
      ]);

      const recentJournals = journalSnap.docs.map((d) => d.data());
      const recentHabits   = habitsSnap.docs.map((d) => d.data());

      if (recentJournals.length === 0 && recentHabits.length === 0) {
        return res.json({
          summary: "No data from the past week yet. Start journaling and tracking habits to unlock your weekly summary!",
        });
      }

      const moodList       = recentJournals.map((j) => `${j.date}: ${j.mood}`).join(", ");
      const entrySummaries = recentJournals.map((j) => `- ${j.date} (${j.mood}): ${j.summary}`).join("\n");
      const habitLines     = recentHabits.map((h) => {
        const done = Object.entries(h.habits).filter(([, v]) => v).map(([k]) => k).join(", ");
        return `${h.date}: ${done || "none completed"}`;
      }).join("\n");

      const prompt = `Based on the following data from the user's past week, generate an encouraging and insightful personal growth summary.

Journal summaries:
${entrySummaries || "No journal entries this week."}

Mood trend: ${moodList || "No moods recorded."}

Habit completion:
${habitLines || "No habits recorded."}

Write a warm, supportive weekly summary with these four sections:
1. Emotional Trend - describe the overall emotional pattern
2. Positive Achievements - celebrate wins, no matter how small
3. Areas for Improvement - gentle, non-judgmental suggestions
4. Encouraging Advice - a motivating closing message

Keep it concise (4–6 sentences total) and personal. Use second person ("you").`;

      const result  = await geminiGenerate(prompt, { endpoint: "GET /api/summary", uid });

      // If quota is exhausted, return a clear message to the frontend
      if (result.isQuotaError) {
        return res.status(429).json({ error: result.text, retrySecs: result.retrySecs });
      }

      res.json({ summary: result.text });

    } catch (err) {
      logger.error("Weekly summary error for uid", uid, ":", err.message);
      next(err);
    }
  });

  return router;
}

module.exports = { createHabitsRouter };
