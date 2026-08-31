/**
 * firebase-config.example.js
 *
 * Template for firebase-config.js.
 * Copy this file to firebase-config.js and fill in your project's values from:
 *   Firebase Console → Project Settings → General → Your apps → Web app
 *
 * Rules:
 *   - Export ONLY the config object. Nothing else.
 *   - Do NOT import Firebase SDK modules here.
 *   - Do NOT call initializeApp() here.
 *   - Firebase is initialized exactly once, inside auth.js.
 *
 * firebase-config.js is gitignored — never commit real credentials.
 */

export const firebaseConfig = {
  apiKey:            "YOUR_API_KEY",
  authDomain:        "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId:             "YOUR_APP_ID",
  measurementId:     "YOUR_MEASUREMENT_ID",
};
