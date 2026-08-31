/**
 * script.js — UrMate Frontend Application
 *
 * Imports getCurrentToken directly from auth.js (ES module import) so
 * there is no dependency on window.__getToken or any other global state.
 */

import { getCurrentToken } from "./auth.js";

// ── Utilities ─────────────────────────────────────────────────────────────────

function formatDate(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr + "T00:00:00");
  return date.toLocaleDateString("en-US", {
    weekday: "short", year: "numeric", month: "short", day: "numeric",
  });
}

function showLoading() {
  document.getElementById("loading-overlay").hidden = false;
  document.getElementById("loading-overlay").removeAttribute("aria-hidden");
}

function hideLoading() {
  document.getElementById("loading-overlay").hidden = true;
  document.getElementById("loading-overlay").setAttribute("aria-hidden", "true");
}

function showFeedback(elementId, message, type = "success") {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = message;
  el.className   = `feedback ${type}`;
  el.hidden      = false;
  setTimeout(() => { el.hidden = true; }, 5000);
}

/**
 * apiFetch — wraps fetch() with automatic auth token attachment.
 *
 * Calls getCurrentToken() (imported from auth.js) to get the current
 * Firebase ID Token and attaches it as an Authorization: Bearer header.
 * The backend verifyToken middleware validates it on every protected route.
 */
async function apiFetch(endpoint, options = {}) {
  const token = await getCurrentToken();

  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res  = await fetch(endpoint, { headers, ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

const moodEmoji = {
  happy:     "😊",
  motivated: "💪",
  neutral:   "😐",
  stressed:  "😤",
  sad:       "😢",
  anxious:   "😰",
};

// ── Navigation ────────────────────────────────────────────────────────────────

const navButtons = document.querySelectorAll(".nav-btn");
const sections   = document.querySelectorAll(".section");

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.section;

    navButtons.forEach((b) => {
      b.classList.remove("active");
      b.removeAttribute("aria-current");
    });
    sections.forEach((s) => {
      s.classList.remove("active");
      s.hidden = true;
    });

    btn.classList.add("active");
    btn.setAttribute("aria-current", "page");

    const targetSection = document.getElementById(`section-${target}`);
    targetSection.hidden = false;
    targetSection.classList.add("active");

    if (target === "journal") loadJournalEntries();
    if (target === "habits")  loadHabitsHistory();
    if (target === "summary") clearSummary();
  });
});

// ── Chat ──────────────────────────────────────────────────────────────────────

const chatHistoryEl = document.getElementById("chat-history");
const chatInput     = document.getElementById("chat-input");
const sendBtn       = document.getElementById("send-btn");

function appendMessage(text, role) {
  const msgEl  = document.createElement("div");
  msgEl.className = `chat-message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = role === "ai" ? "🌱" : "🙂";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  const p = document.createElement("p");
  p.textContent = text;
  bubble.appendChild(p);

  msgEl.appendChild(avatar);
  msgEl.appendChild(bubble);
  chatHistoryEl.appendChild(msgEl);
  chatHistoryEl.scrollTop = chatHistoryEl.scrollHeight;
  return msgEl;
}

function showTypingIndicator() {
  const el = document.createElement("div");
  el.className = "chat-message ai";
  el.id        = "typing-indicator";
  el.setAttribute("aria-label", "UrMate is reflecting");

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = "🌱";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  const label = document.createElement("p");
  label.className   = "typing-label";
  label.textContent = "UrMate is reflecting...";

  const indicator = document.createElement("div");
  indicator.className = "typing-indicator";
  indicator.innerHTML = "<span></span><span></span><span></span>";

  bubble.appendChild(label);
  bubble.appendChild(indicator);
  el.appendChild(avatar);
  el.appendChild(bubble);
  chatHistoryEl.appendChild(el);
  chatHistoryEl.scrollTop = chatHistoryEl.scrollHeight;
}

function removeTypingIndicator() {
  const el = document.getElementById("typing-indicator");
  if (el) el.remove();
}

async function sendMessage() {
  const text = chatInput.value.trim();
  if (!text) return;

  appendMessage(text, "user");
  chatInput.value      = "";
  chatInput.style.height = "auto";
  sendBtn.disabled     = true;
  showTypingIndicator();

  try {
    const data = await apiFetch("/api/chat", {
      method: "POST",
      body:   JSON.stringify({ message: text }),
    });
    removeTypingIndicator();
    appendMessage(data.reply, "ai");
  } catch (err) {
    removeTypingIndicator();
    // Show quota message as a chat bubble rather than a generic error
    const msg = err.message.includes("quota") || err.message.includes("429") || err.message.includes("rest")
      ? err.message
      : "I'm having trouble connecting right now. Please try again.";
    appendMessage(msg, "ai");
    console.error(err);
  } finally {
    sendBtn.disabled = false;
    chatInput.focus();
  }
}

sendBtn.addEventListener("click", sendMessage);

chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

chatInput.addEventListener("input", () => {
  chatInput.style.height = "auto";
  chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + "px";
});

document.querySelectorAll(".prompt-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    chatInput.value = chip.dataset.prompt;
    chatInput.focus();
    chatInput.dispatchEvent(new Event("input"));
    chatInput.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
});

// ── Journal ───────────────────────────────────────────────────────────────────

const journalInput   = document.getElementById("journal-input");
const saveJournalBtn = document.getElementById("save-journal-btn");
const journalList    = document.getElementById("journal-list");

async function loadJournalEntries() {
  try {
    const entries = await apiFetch("/api/journal");
    renderJournalEntries(entries);
  } catch (err) {
    console.error("Failed to load journal entries:", err);
  }
}

function renderJournalEntries(entries) {
  if (!entries || entries.length === 0) {
    journalList.innerHTML = '<p class="empty-state">No entries yet. Start writing to see your journey unfold.</p>';
    return;
  }

  // Already ordered newest-first by the backend (orderBy createdAt desc)
  journalList.innerHTML = "";
  entries.forEach((entry) => {
    const el = document.createElement("article");
    el.className = "journal-entry";
    el.setAttribute("aria-label", `Journal entry from ${formatDate(entry.date)}`);

    const emoji = moodEmoji[entry.mood] || "📝";
    el.innerHTML = `
      <div class="journal-entry-header">
        <span class="journal-entry-date">${formatDate(entry.date)}</span>
        <span class="mood-badge ${entry.mood}" aria-label="Mood: ${entry.mood}">${emoji} ${entry.mood}</span>
      </div>
      <p class="journal-entry-text">${escapeHTML(entry.entry)}</p>
      ${entry.summary ? `<p class="journal-entry-summary">${escapeHTML(entry.summary)}</p>` : ""}
    `;
    journalList.appendChild(el);
  });
}

saveJournalBtn.addEventListener("click", async () => {
  const text = journalInput.value.trim();
  if (!text) {
    showFeedback("journal-feedback", "Please write something before saving.", "error");
    return;
  }

  saveJournalBtn.disabled    = true;
  saveJournalBtn.textContent = "Saving…";
  showLoading();

  try {
    await apiFetch("/api/journal", {
      method: "POST",
      body:   JSON.stringify({ entry: text }),
    });
    journalInput.value = "";
    showFeedback("journal-feedback", "✓ Entry saved! AI summary generated.", "success");
    loadJournalEntries();
  } catch (err) {
    showFeedback("journal-feedback", err.message, "error");
  } finally {
    saveJournalBtn.disabled    = false;
    saveJournalBtn.textContent = "Save Entry";
    hideLoading();
  }
});

// ── Habits ────────────────────────────────────────────────────────────────────

const saveHabitsBtn   = document.getElementById("save-habits-btn");
const habitsHistoryEl = document.getElementById("habits-history");
const habitsTodayDate = document.getElementById("habits-today-date");

const HABIT_NAMES = {
  study: "Study", exercise: "Exercise", reading: "Reading",
  meditation: "Meditation", sleep: "Sleep 7+ Hours",
};
const HABIT_EMOJIS = {
  study: "📚", exercise: "🏃", reading: "📖", meditation: "🧘", sleep: "😴",
};

habitsTodayDate.textContent = formatDate(new Date().toISOString().split("T")[0]);

async function loadHabitsHistory() {
  try {
    const records = await apiFetch("/api/habits");
    renderHabitsHistory(records);

    const today       = new Date().toISOString().split("T")[0];
    const todayRecord = records.find((r) => r.date === today);
    if (todayRecord) {
      Object.entries(todayRecord.habits).forEach(([key, val]) => {
        const cb = document.getElementById(`habit-${key}`);
        if (cb) cb.checked = val;
      });
    }
  } catch (err) {
    console.error("Failed to load habits:", err);
  }
}

function renderHabitsHistory(records) {
  if (!records || records.length === 0) {
    habitsHistoryEl.innerHTML = '<p class="empty-state">No habit records yet. Start tracking today!</p>';
    return;
  }

  const sorted = [...records].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10);
  habitsHistoryEl.innerHTML = "";

  sorted.forEach((rec) => {
    const el = document.createElement("div");
    el.className = "habits-record";

    const chips = Object.entries(rec.habits).map(([key, val]) => {
      const emoji = HABIT_EMOJIS[key] || "";
      const label = HABIT_NAMES[key] || key;
      return `<span class="habit-chip ${val ? "done" : "missed"}" aria-label="${label}: ${val ? "completed" : "missed"}">${emoji} ${label}</span>`;
    }).join("");

    el.innerHTML = `
      <div class="habits-record-date">${formatDate(rec.date)}</div>
      <div class="habits-record-chips">${chips}</div>
    `;
    habitsHistoryEl.appendChild(el);
  });
}

saveHabitsBtn.addEventListener("click", async () => {
  const habits = {
    study:      document.getElementById("habit-study").checked,
    exercise:   document.getElementById("habit-exercise").checked,
    reading:    document.getElementById("habit-reading").checked,
    meditation: document.getElementById("habit-meditation").checked,
    sleep:      document.getElementById("habit-sleep").checked,
  };

  saveHabitsBtn.disabled    = true;
  saveHabitsBtn.textContent = "Saving…";

  try {
    await apiFetch("/api/habits", {
      method: "POST",
      body:   JSON.stringify({ habits }),
    });
    showFeedback("habits-feedback", "✓ Habits saved for today. Keep it up!", "success");
    loadHabitsHistory();
  } catch (err) {
    showFeedback("habits-feedback", err.message, "error");
  } finally {
    saveHabitsBtn.disabled    = false;
    saveHabitsBtn.textContent = "Save Habits";
  }
});

// ── Summary ───────────────────────────────────────────────────────────────────

const generateSummaryBtn = document.getElementById("generate-summary-btn");
const summaryResult      = document.getElementById("summary-result");
const summaryContent     = document.getElementById("summary-content");

function clearSummary() {
  summaryResult.hidden     = true;
  summaryContent.textContent = "";
}

generateSummaryBtn.addEventListener("click", async () => {
  generateSummaryBtn.disabled = true;
  showLoading();

  try {
    const data = await apiFetch("/api/summary");
    summaryContent.textContent = data.summary;
    summaryResult.hidden       = false;
    summaryResult.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (err) {
    summaryContent.textContent = "Failed to generate summary. Please try again.";
    summaryResult.hidden       = false;
  } finally {
    generateSummaryBtn.disabled = false;
    hideLoading();
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeHTML(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ── App lifecycle — wait for auth before loading any data ─────────────────────

/**
 * loadChatHistory
 * Called once when the user signs in. Fetches previous messages from the
 * backend and renders them in the chat window so the conversation continues
 * where the user left off — even after a page refresh or new device.
 */
async function loadChatHistory() {
  try {
    const data = await apiFetch("/api/chat/history");
    const messages = data.messages || [];

    // Start with the welcome message, then append stored history
    chatHistoryEl.innerHTML = `
      <div class="chat-message ai">
        <div class="avatar" aria-hidden="true">🌱</div>
        <div class="bubble">
          <p>Welcome back! I'm here whenever you're ready to reflect. 🌱</p>
        </div>
      </div>`;

    // Render each stored turn in order
    messages.forEach((msg) => {
      // Map Firestore role names to UI role names
      const uiRole = msg.role === "model" ? "ai" : "user";
      appendMessage(msg.text, uiRole);
    });

    // If no previous messages, show the original first-time greeting instead
    if (messages.length === 0) {
      chatHistoryEl.innerHTML = `
        <div class="chat-message ai">
          <div class="avatar" aria-hidden="true">🌱</div>
          <div class="bubble">
            <p>Hey there! I'm UrMate, your personal growth companion. How are you feeling today?</p>
          </div>
        </div>`;
    }

    // Scroll to the latest message
    chatHistoryEl.scrollTop = chatHistoryEl.scrollHeight;
  } catch (err) {
    // Non-fatal — show welcome message if history fails to load
    console.error("Failed to load chat history:", err);
    chatHistoryEl.innerHTML = `
      <div class="chat-message ai">
        <div class="avatar" aria-hidden="true">🌱</div>
        <div class="bubble">
          <p>Hey there! I'm UrMate, your personal growth companion. How are you feeling today?</p>
        </div>
      </div>`;
  }
}

// When the user signs in, auth.js fires "urmate:authed".
// Load their persistent chat history from the backend.
window.addEventListener("urmate:authed", () => {
  loadChatHistory();
});

// When the user signs out, clear sensitive data from the DOM immediately.
window.addEventListener("urmate:signedout", () => {
  // Clear chat so next user doesn't see previous user's messages
  chatHistoryEl.innerHTML = "";
  journalList.innerHTML   = "";
  habitsHistoryEl.innerHTML = "";
  summaryContent.textContent = "";
  summaryResult.hidden = true;
});
