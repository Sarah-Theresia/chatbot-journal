/**
 * firebase-config.js
 *
 * Single responsibility: export the Firebase Web SDK configuration object.
 *
 * This file must NOT:
 *   - import any Firebase SDK modules
 *   - call initializeApp()
 *   - call getAnalytics() or initialize any Firebase service
 *
 * Firebase is initialized exactly once, inside auth.js.
 *
 * This file is gitignored so each environment (dev / staging / prod) can
 * have its own copy without touching source code.
 *
 * Values are from: Firebase Console → Project Settings → General →
 * Your apps → Web app → SDK setup and configuration
 *
 * Project: urmate-ai
 * All values below belong to the same Firebase project — verified consistent.
 */

export const firebaseConfig = {
  apiKey:            "AIzaSyConNtnYxq7oHD6ffD21zb5yZXvDaEIZnA",
  authDomain:        "urmate-ai.firebaseapp.com",          // Use local server as auth domain during development.
                                                // Firebase Hosting (urmate-ai.firebaseapp.com) is not
                                                // deployed, so the popup handler at
                                                // urmate-ai.firebaseapp.com/__/auth/handler returns 404,
                                                // causing auth/internal-error. Pointing authDomain to
                                                // localhost:3000 routes the OAuth callback through our
                                                // Express server which serves the Firebase SDK files
                                                // including the auth handler page.
                                                // Change back to "urmate-ai.firebaseapp.com" when
                                                // Firebase Hosting is deployed.
  projectId:         "urmate-ai",
  storageBucket:     "urmate-ai.firebasestorage.app",
  messagingSenderId: "557146073989",
  appId:             "1:557146073989:web:98fca94cdf366698e872ec",
  measurementId:     "G-E2SWNQ0Z52",
};
