/**
 * auth.js — Firebase Authentication (Client Side)
 *
 * ── Authentication lifecycle ──────────────────────────────────────────────────
 *
 *  1. User submits email + password on the sign-in or sign-up form.
 *  2. Firebase Client SDK authenticates the user and returns a signed JWT
 *     called an ID Token (valid for 1 hour, auto-refreshed by the SDK).
 *  3. onAuthStateChanged fires — the app UI transitions from auth screen
 *     to the main application and dispatches "urmate:authed".
 *  4. script.js listens for "urmate:authed" and begins loading user data.
 *  5. Before every API request, script.js calls getCurrentToken() (exported
 *     from this module) to get the current ID Token and attaches it as:
 *       Authorization: Bearer <token>
 *  6. The Express backend (middleware/auth.js) calls
 *     admin.auth().verifyIdToken(token) on every protected route.
 *     Valid token → req.user.uid is set → route handler runs.
 *     Invalid/expired token → 401 Unauthorized is returned immediately.
 *  7. All Firestore queries are scoped to req.user.uid so users only
 *     ever access their own data.
 *
 * ── Responsibilities ──────────────────────────────────────────────────────────
 *  - Initialise the Firebase Client SDK from firebase-config.js
 *  - Handle sign-in, sign-up, and sign-out
 *  - Monitor auth state and show/hide the auth screen vs app
 *  - Export getCurrentToken() for use by script.js
 */

import { initializeApp }                         from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword,
         createUserWithEmailAndPassword,
         sendPasswordResetEmail,
         signInAnonymously,
         GoogleAuthProvider,
         signInWithPopup,
         signOut, onAuthStateChanged }           from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig }                        from "./firebase-config.js";

// ── Constants ─────────────────────────────────────────────────────────────────

const MIN_PASSWORD_LENGTH = 6;

// Maps Firebase error codes to user-friendly messages shown in the UI.
// Internal error codes are logged separately (see handleAuthError).
// Full code reference: https://firebase.google.com/docs/auth/admin/errors
const AUTH_ERROR_MESSAGES = {
  "auth/user-not-found":         "No account found with that email.",
  "auth/wrong-password":         "Incorrect password. Please try again.",
  "auth/email-already-in-use":   "An account with that email already exists.",
  "auth/invalid-email":          "Please enter a valid email address.",
  "auth/weak-password":          `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  "auth/too-many-requests":      "Too many attempts. Please try again later.",
  "auth/network-request-failed": "Network error. Check your connection.",
  "auth/invalid-credential":     "Invalid email or password.",
};

// ── Firebase initialisation ───────────────────────────────────────────────────

const firebaseApp    = initializeApp(firebaseConfig);
const auth           = getAuth(firebaseApp);
const googleProvider = new GoogleAuthProvider();

// ── DOM references ────────────────────────────────────────────────────────────
// Each reference is checked for existence before use so the module degrades
// gracefully if loaded on a page that doesn't include the auth UI.

function getEl(id) {
  return document.getElementById(id);
}

const authScreen      = getEl("auth-screen");
const appEl           = getEl("app");
const userEmailEl     = getEl("user-email");
const guestBadge      = getEl("guest-badge");
const authError       = getEl("auth-error");
const authSuccess     = getEl("auth-success");
const loginBtn        = getEl("login-btn");
const signupBtn       = getEl("signup-btn");
const guestBtn        = getEl("guest-btn");
const googleSigninBtn = getEl("google-signin-btn");
const googleSignupBtn = getEl("google-signup-btn");
const logoutBtn       = getEl("logout-btn");
const tabLogin        = getEl("tab-login");
const tabSignup       = getEl("tab-signup");
const panelLogin      = getEl("panel-login");
const panelSignup     = getEl("panel-signup");
const panelReset      = getEl("panel-reset");
const forgotBtn       = getEl("forgot-password-btn");
const backToLoginBtn  = getEl("back-to-login-btn");
const resetBtn        = getEl("reset-btn");

// Guard: if the core auth elements are absent, do not proceed.
if (!authScreen || !appEl || !loginBtn || !signupBtn) {
  console.warn("auth.js: required DOM elements not found — authentication UI not initialised.");
}

// ── Show / hide password toggles ─────────────────────────────────────────────
document.querySelectorAll(".btn-show-password").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input     = getEl(btn.dataset.target);
    if (!input) return;

    const showing   = input.type === "text";
    input.type      = showing ? "password" : "text";
    btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");

    // Swap which SVG paths are visible inside the single icon
    btn.querySelectorAll(".eye-open").forEach(el  => el.style.display = showing ? "" : "none");
    btn.querySelectorAll(".eye-closed").forEach(el => el.style.display = showing ? "none" : "");
  });
});

// ── Helper: clear all auth form fields ───────────────────────────────────────
// Called after sign-up succeeds so credentials never pre-fill the sign-in form.
function clearAllForms() {
  ["login-email", "login-password", "signup-email", "signup-password", "reset-email"].forEach((id) => {
    const el = getEl(id);
    if (el) el.value = "";
  });
  // Reset all password fields back to hidden and restore closed-eye state
  document.querySelectorAll(".btn-show-password").forEach((btn) => {
    const input = getEl(btn.dataset.target);
    if (input) input.type = "password";
    btn.querySelectorAll(".eye-open").forEach(el  => el.style.display = "");
    btn.querySelectorAll(".eye-closed").forEach(el => el.style.display = "none");
    btn.setAttribute("aria-label", "Show password");
  });
}

// ── Auth state observer ───────────────────────────────────────────────────────
// Single source of truth for whether the user is signed in.
// Runs immediately on page load and on every subsequent auth state change.
//
// Guard: track the last known uid so token refreshes (which re-fire
// onAuthStateChanged every hour) do NOT dispatch urmate:authed again and
// reset the chat window mid-conversation.

let lastKnownUid = undefined; // undefined = not yet initialised

onAuthStateChanged(auth, (user) => {
  if (user) {
    if (authScreen) authScreen.hidden = true;
    if (appEl)      appEl.hidden      = false;

    if (user.isAnonymous) {
      if (userEmailEl) userEmailEl.textContent = "";
      if (guestBadge)  guestBadge.hidden = false;
    } else {
      if (userEmailEl) userEmailEl.textContent = user.email;
      if (guestBadge)  guestBadge.hidden = true;
    }

    // Only dispatch urmate:authed when the signed-in user actually changes
    // (first sign-in or switching accounts). Silent token refreshes keep the
    // same uid and must NOT reset the chat window.
    if (user.uid !== lastKnownUid) {
      lastKnownUid = user.uid;
      window.dispatchEvent(new CustomEvent("urmate:authed", { detail: { user } }));
    }
  } else {
    if (authScreen) authScreen.hidden = false;
    if (appEl)      appEl.hidden      = true;
    if (guestBadge) guestBadge.hidden = true;
    lastKnownUid = null;
    window.dispatchEvent(new CustomEvent("urmate:signedout"));
  }
});

// ── getCurrentToken (exported) ────────────────────────────────────────────────
// Imported directly by script.js — no window attachment needed.
// Returns the current Firebase ID Token, refreshing it if close to expiry.
// Returns null when no user is signed in.

export async function getCurrentToken() {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken(/* forceRefresh= */ false);
}

// ── Tab switching ─────────────────────────────────────────────────────────────

if (tabLogin && tabSignup && panelLogin && panelSignup) {
  tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabLogin.setAttribute("aria-selected", "true");
    tabSignup.classList.remove("active");
    tabSignup.setAttribute("aria-selected", "false");
    panelLogin.hidden  = false;
    panelSignup.hidden = true;
    if (panelReset) panelReset.hidden = true;
    clearMessages();
  });

  tabSignup.addEventListener("click", () => {
    tabSignup.classList.add("active");
    tabSignup.setAttribute("aria-selected", "true");
    tabLogin.classList.remove("active");
    tabLogin.setAttribute("aria-selected", "false");
    panelSignup.hidden = false;
    panelLogin.hidden  = true;
    if (panelReset) panelReset.hidden = true;
    clearMessages();
  });
}

// ── Forgot password ───────────────────────────────────────────────────────────

if (forgotBtn) {
  forgotBtn.addEventListener("click", () => {
    // Pre-fill reset email from whatever the user typed in the login field
    const loginEmail = getEl("login-email")?.value.trim();
    const resetEmailEl = getEl("reset-email");
    if (resetEmailEl && loginEmail) resetEmailEl.value = loginEmail;

    // Show reset panel, hide all others, hide tabs
    if (panelLogin)  panelLogin.hidden  = true;
    if (panelSignup) panelSignup.hidden = true;
    if (panelReset)  panelReset.hidden  = false;
    // Visually deselect both tabs while the reset panel is active
    if (tabLogin)  { tabLogin.classList.remove("active");  tabLogin.setAttribute("aria-selected", "false"); }
    if (tabSignup) { tabSignup.classList.remove("active"); tabSignup.setAttribute("aria-selected", "false"); }
    clearMessages();
    getEl("reset-email")?.focus();
  });
}

if (backToLoginBtn) {
  backToLoginBtn.addEventListener("click", () => {
    if (panelReset)  panelReset.hidden  = true;
    if (panelLogin)  panelLogin.hidden  = false;
    if (tabLogin)  { tabLogin.classList.add("active");  tabLogin.setAttribute("aria-selected", "true"); }
    if (tabSignup) { tabSignup.classList.remove("active"); tabSignup.setAttribute("aria-selected", "false"); }
    clearMessages();
  });
}

// ── Password reset ────────────────────────────────────────────────────────────

let isSendingReset = false;

if (resetBtn) {
  resetBtn.addEventListener("click", handlePasswordReset);
}

const resetEmailInputEl = getEl("reset-email");
if (resetEmailInputEl) {
  resetEmailInputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handlePasswordReset();
  });
}

async function handlePasswordReset() {
  if (isSendingReset) return;

  const email = getEl("reset-email")?.value.trim() ?? "";
  if (!email) {
    showAuthError("Please enter your email address.");
    return;
  }

  isSendingReset = true;
  if (resetBtn) { resetBtn.disabled = true; resetBtn.textContent = "Sending…"; }
  clearMessages();

  try {
    await sendPasswordResetEmail(auth, email);
    showAuthSuccess("Reset email sent! Check your inbox (and spam folder).");
    if (resetEmailInputEl) resetEmailInputEl.value = "";
  } catch (err) {
    // Log full error details to browser console for diagnosis
    console.error("[Password reset error] code:", err.code, "| message:", err.message);

    if (err.code === "auth/invalid-email") {
      showAuthError("Please enter a valid email address.");
    } else if (err.code === "auth/user-not-found") {
      // Show generic message — don't confirm whether account exists
      showAuthSuccess("Reset email sent! Check your inbox (and spam folder).");
    } else if (err.code === "auth/too-many-requests") {
      showAuthError("Too many attempts. Please wait a moment before trying again.");
    } else if (err.code === "auth/network-request-failed") {
      showAuthError("Network error. Check your connection and try again.");
    } else {
      showAuthError("Failed to send reset email. Please try again.");
    }
  } finally {
    isSendingReset = false;
    if (resetBtn) { resetBtn.disabled = false; resetBtn.textContent = "Send Reset Email"; }
  }
}

// ── Sign in ───────────────────────────────────────────────────────────────────
// isLoading flags prevent concurrent requests from rapid clicks or Enter spam.

let isSigningIn  = false;
let isSigningUp  = false;

if (loginBtn) {
  loginBtn.addEventListener("click", handleSignIn);
}

const loginPasswordEl = getEl("login-password");
if (loginPasswordEl) {
  loginPasswordEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSignIn();
  });
}

async function handleSignIn() {
  if (isSigningIn) return; // prevent duplicate concurrent requests

  const email    = getEl("login-email")?.value.trim()  ?? "";
  const password = getEl("login-password")?.value       ?? "";

  if (!email || !password) {
    showAuthError("Please enter your email and password.");
    return;
  }

  isSigningIn = true;
  setAuthLoading(loginBtn, true, "Signing in…");
  clearMessages();

  try {
    await signInWithEmailAndPassword(auth, email, password);
    // onAuthStateChanged handles the UI transition
  } catch (err) {
    handleAuthError(err);
  } finally {
     isSigningIn = false;
    setAuthLoading(loginBtn, false);
  }
}

// ── Sign up ───────────────────────────────────────────────────────────────────

if (signupBtn) {
  signupBtn.addEventListener("click", handleSignUp);
}

const signupPasswordEl = getEl("signup-password");
if (signupPasswordEl) {
  signupPasswordEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSignUp();
  });
}

async function handleSignUp() {
  if (isSigningUp) return; // prevent duplicate concurrent requests

  const email    = getEl("signup-email")?.value.trim()  ?? "";
  const password = getEl("signup-password")?.value       ?? "";

  if (!email || !password) {
    showAuthError("Please enter an email and password.");
    return;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    showAuthError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    return;
  }

  isSigningUp = true;
  setAuthLoading(signupBtn, true, "Creating account…");
  clearMessages();

  try {
    await createUserWithEmailAndPassword(auth, email, password);
    // Clear all forms so credentials never appear in the sign-in tab
    clearAllForms();
    // Show brief success — onAuthStateChanged transitions to the app shortly after
    showAuthSuccess("✓ Account created! Taking you to your dashboard…");
  } catch (err) {
    handleAuthError(err);
  } finally {
    isSigningUp = false;
    setAuthLoading(signupBtn, false);
  }
}

// ── Sign out ──────────────────────────────────────────────────────────────────

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    try {
      await signOut(auth);
      // onAuthStateChanged handles reverting UI to auth screen
    } catch (err) {
      console.error("[Sign-out error]", err.code, err.message);
      // Show error in the auth error element if available,
      // otherwise fall back to alert so the user isn't left confused.
      if (authError) {
        showAuthError("Sign-out failed. Please try again.");
      } else {
        alert("Sign-out failed. Please refresh the page.");
      }
    }
  });
}

// ── Google Sign-in ────────────────────────────────────────────────────────────
// Uses Firebase signInWithPopup. Works for both sign-in and sign-up —
// Firebase creates an account automatically on first Google sign-in.

let isSigningInWithGoogle = false;

async function handleGoogleSignIn() {
  if (isSigningInWithGoogle) return;
  isSigningInWithGoogle = true;
  clearMessages();
  if (googleSigninBtn) { googleSigninBtn.disabled = true; googleSigninBtn.textContent = "Please wait…"; }
  if (googleSignupBtn) { googleSignupBtn.disabled = true; googleSignupBtn.textContent = "Please wait…"; }

  try {
    await signInWithPopup(auth, googleProvider);
    clearAllForms();
    // onAuthStateChanged handles the UI transition
  } catch (err) {
    console.error("========== GOOGLE SIGN IN ERROR ==========");
    console.error("code:", err.code);
    console.error("message:", err.message);
    console.error("full error:", err);
    console.error("customData:", err.customData);
    try {
      console.error("credential:", GoogleAuthProvider.credentialFromError(err));
    } catch (credentialError) {
      console.error("credential extraction failed:", credentialError);
    }
    console.error("==========================================");

    if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") {
      // Distinguish: if auth state didn't change, this was likely an OAuth
      // failure (not a deliberate user close) — show a hint.
      if (auth.currentUser === null) {
        showAuthError("Google sign-in was cancelled. Please try again.");
      }
      // If the user was already signed in (account switch cancelled), stay silent.
    } else if (err.code === "auth/popup-blocked") {
      showAuthError("Popup was blocked. Please allow popups for this site and try again.");
    } else if (err.code === "auth/unauthorized-domain") {
      showAuthError("This domain is not authorized for Google Sign-In. Please contact support.");
    } else {
      showAuthError(`Google sign-in failed (${err.code}). Please try again.`);
    }
  } finally {
    isSigningInWithGoogle = false;
    if (googleSigninBtn) { googleSigninBtn.disabled = false; googleSigninBtn.textContent = "Continue with Google"; }
    if (googleSignupBtn) { googleSignupBtn.disabled = false; googleSignupBtn.textContent = "Sign up with Google"; }
  }
}

if (googleSigninBtn) googleSigninBtn.addEventListener("click", handleGoogleSignIn);
if (googleSignupBtn) googleSignupBtn.addEventListener("click", handleGoogleSignIn);

// ── Guest mode ────────────────────────────────────────────────────────────────
// Uses Firebase Anonymous Authentication. The user gets a real uid and can
// use all app features. Their data is stored in Firestore under that uid.
// When they sign out, the anonymous account is abandoned — data is NOT
// accessible again unless they upgrade to a named account.

let isSigningInAsGuest = false;

if (guestBtn) {
  guestBtn.addEventListener("click", async () => {
    if (isSigningInAsGuest) return;
    isSigningInAsGuest = true;
    guestBtn.disabled    = true;
    guestBtn.textContent = "Please wait…";
    clearMessages();

    try {
      await signInAnonymously(auth);
      // onAuthStateChanged handles the UI transition
    } catch (err) {
      console.error("[Guest sign-in error]", err.code, err.message);
      showAuthError("Guest sign-in failed. Please try again.");
    } finally {
      isSigningInAsGuest   = false;
      guestBtn.disabled    = false;
      guestBtn.textContent = "Continue as Guest";
    }
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * showAuthError
 * Displays a user-friendly error message and moves keyboard focus to it
 * so screen readers announce the failure immediately via the aria-live region.
 */
function showAuthError(message) {
  if (!authError) return;
  if (authSuccess) { authSuccess.hidden = true; authSuccess.textContent = ""; }
  authError.textContent = message;
  authError.hidden      = false;
  authError.focus();
}

/**
 * showAuthSuccess
 * Displays a non-error status message (e.g. reset email sent confirmation).
 */
function showAuthSuccess(message) {
  if (!authSuccess) return;
  if (authError) { authError.hidden = true; authError.textContent = ""; }
  authSuccess.textContent = message;
  authSuccess.hidden      = false;
  authSuccess.focus();
}

/** Clears both the error and success message areas. */
function clearMessages() {
  if (authError)   { authError.textContent   = ""; authError.hidden   = true; }
  if (authSuccess) { authSuccess.textContent = ""; authSuccess.hidden = true; }
}

/**
 * handleAuthError
 * Logs the raw Firebase error to the console for debugging, then shows
 * a friendly message to the user. The user never sees err.code or err.message.
 */
function handleAuthError(err) {
  console.error("[Auth error]", err.code, err.message);
  showAuthError(AUTH_ERROR_MESSAGES[err.code] ?? "Authentication failed. Please try again.");
}

/**
 * setAuthLoading
 * Disables the button and shows a waiting label while a request is in flight.
 */
function setAuthLoading(btn, loading, loadingText = "Please wait…") {
  if (!btn) return;
  const idleLabels = {
    "login-btn":  "Sign In",
    "signup-btn": "Create Account",
  };
  btn.disabled    = loading;
  btn.textContent = loading ? loadingText : (idleLabels[btn.id] ?? btn.dataset.idleLabel ?? "Submit");
}
