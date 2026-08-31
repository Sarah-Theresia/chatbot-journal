/**
 * lib/utils.js
 *
 * Pure utility functions shared across routes.
 * No I/O, no side effects — safe to import anywhere.
 */

"use strict";

/** Returns today's date as "YYYY-MM-DD" in UTC. */
function getTodayDate() {
  return new Date().toISOString().split("T")[0];
}

/** Returns the date 7 days ago as "YYYY-MM-DD" in UTC. */
function getWeekAgoDate() {
  const d = new Date();
  d.setDate(d.getDate() - 7);
  return d.toISOString().split("T")[0];
}

/**
 * detectMood(text)
 * Simple keyword-based mood classifier.
 * Returns one of: happy | motivated | stressed | sad | anxious | neutral
 */
function detectMood(text) {
  const lower = text.toLowerCase();
  if (/happy|joy|great|wonderful|excited|fantastic|elated|amazing/.test(lower))  return "happy";
  if (/motivat|inspired|energized|determined|productive|accomplish/.test(lower))  return "motivated";
  if (/stress|overwhelm|pressure|too much|exhausted|burned out/.test(lower))      return "stressed";
  if (/sad|unhappy|down|depress|low|miss|grief|cry/.test(lower))                  return "sad";
  if (/anxious|anxiety|worried|nervous|panic|fear|scared/.test(lower))            return "anxious";
  return "neutral";
}

/**
 * sanitizeInput(str)
 * Strips null bytes and non-printable control characters, trims whitespace,
 * and enforces a 2000-character hard cap.
 */
function sanitizeInput(str) {
  if (typeof str !== "string") return "";
  return str
    .replace(/\0/g, "")
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .trim()
    .slice(0, 2000);
}

module.exports = { getTodayDate, getWeekAgoDate, detectMood, sanitizeInput };
