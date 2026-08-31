/**
 * lib/chat.js
 *
 * Manages per-user conversation history using Firestore as the persistent
 * store and an in-memory Map as a write-through cache.
 *
 * Architecture:
 *   - Firestore subcollection  users/{uid}/chatMessages  is the source of truth.
 *   - chatCache Map            is populated on first access per server session.
 *   - Subsequent requests      read from cache (zero extra Firestore reads).
 *   - Every write              goes to both cache and Firestore atomically.
 *   - History is capped        at MAX_CHAT_TURNS to bound storage and token cost.
 *
 * Pruning strategy:
 *   Rather than reading all documents from Firestore on every write, we track
 *   the count in the cache. Firestore is only queried for pruning when the
 *   in-memory count exceeds the cap — which is rare in normal usage.
 *   If pruning fails (transient Firestore error), the error is logged but the
 *   chat response is not affected.
 */

"use strict";

const { FieldValue } = require("firebase-admin/firestore");
const logger = require("./logger");

// Maximum number of individual turns (user + model) stored per user.
// 40 turns = 20 exchanges. Older turns are pruned automatically.
const MAX_CHAT_TURNS = 40;

// Write-through cache. Source of truth is always Firestore.
// Structure: uid → { history: Array<{ role, text }>, count: number }
const chatCache = new Map();

/**
 * getChatMessagesRef(db, uid)
 * Returns the Firestore CollectionReference for a user's chat messages.
 * Subcollection path scopes data by uid at the query level — no composite
 * index needed, no risk of cross-user data leakage.
 */
function getChatMessagesRef(db, uid) {
  return db.collection("users").doc(uid).collection("chatMessages");
}

/**
 * loadChatHistory(db, uid)
 * Fetches the last MAX_CHAT_TURNS messages from Firestore, populates the
 * cache, and returns the history array. Called once per user per server
 * session on a cache miss.
 */
async function loadChatHistory(db, uid) {
  const ref      = getChatMessagesRef(db, uid);
  const snapshot = await ref
    .orderBy("createdAt", "asc")
    .limitToLast(MAX_CHAT_TURNS)
    .get();

  const history = snapshot.docs.map((doc) => ({
    role: doc.data().role,
    text: doc.data().text,
  }));

  chatCache.set(uid, { history, count: history.length });
  return history;
}

/**
 * getOrLoadChatHistory(db, uid)
 * Returns cached history on a hit, otherwise loads from Firestore.
 * This is the primary read path called on every POST /api/chat.
 */
async function getOrLoadChatHistory(db, uid) {
  if (chatCache.has(uid)) return chatCache.get(uid).history;
  return loadChatHistory(db, uid);
}

/**
 * appendChatTurns(db, uid, userText, modelText)
 * Writes one user turn and one model turn to Firestore in a single batch
 * (atomic — both succeed or both fail), then updates the in-memory cache.
 *
 * Uses the in-memory count to decide whether pruning is needed, avoiding
 * an extra full-collection Firestore read on every message.
 * Pruning errors are non-fatal — the chat response always succeeds.
 */
async function appendChatTurns(db, uid, userText, modelText) {
  const ref   = getChatMessagesRef(db, uid);
  const batch = db.batch();
  const now   = FieldValue.serverTimestamp();

  batch.set(ref.doc(), { role: "user",  text: userText,  createdAt: now });
  batch.set(ref.doc(), { role: "model", text: modelText, createdAt: now });
  await batch.commit();

  // Update in-memory cache
  const cached = chatCache.get(uid) || { history: [], count: 0 };
  cached.history.push({ role: "user",  text: userText  });
  cached.history.push({ role: "model", text: modelText });
  cached.count += 2;
  chatCache.set(uid, cached);

  // Prune if the in-memory count shows we're over the cap
  if (cached.count > MAX_CHAT_TURNS) {
    pruneOldTurns(db, uid).catch((err) => {
      // Non-fatal — log and continue. Chat response already succeeded.
      logger.error("pruneOldTurns failed (non-fatal):", err.message);
    });
  }
}

/**
 * pruneOldTurns(db, uid)
 * Deletes the oldest documents that exceed MAX_CHAT_TURNS.
 * Uses a Firestore query to find the excess, then deletes in a batch.
 * Updates the cache count after deletion.
 */
async function pruneOldTurns(db, uid) {
  const ref      = getChatMessagesRef(db, uid);
  const snapshot = await ref.orderBy("createdAt", "asc").get();
  const total    = snapshot.docs.length;

  if (total <= MAX_CHAT_TURNS) return;

  const toDelete = snapshot.docs.slice(0, total - MAX_CHAT_TURNS);
  const batch    = db.batch();
  toDelete.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();

  // Sync the cache
  const cached = chatCache.get(uid);
  if (cached) {
    cached.history = cached.history.slice(cached.history.length - MAX_CHAT_TURNS);
    cached.count   = MAX_CHAT_TURNS;
    chatCache.set(uid, cached);
  }
}

module.exports = {
  loadChatHistory,
  getOrLoadChatHistory,
  appendChatTurns,
};
