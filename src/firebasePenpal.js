// Third Firebase app: the penpal letter-exchange platform (own EU project, kept apart from
// the website (src/firebase.js) and the student portal (src/firebasePortal.js)).
// Staging first: lgi-penpals-staging. The production project gets its own values later.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

const penpalConfig = {
  apiKey: process.env.REACT_APP_PENPAL_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_PENPAL_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_PENPAL_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_PENPAL_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_PENPAL_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_PENPAL_FIREBASE_APP_ID
};

// If the env vars are missing, the penpal platform is switched off instead of crashing the website.
export const penpalConfigured = Boolean(penpalConfig.apiKey && penpalConfig.projectId);

let penpalAuth = null;
let penpalDb = null;
let penpalFunctions = null;

if (penpalConfigured) {
  // Named app so it never clashes with the default (website) app or the portal app.
  const penpalApp = initializeApp(penpalConfig, "penpal");
  // App Check (Fraud Defense / reCAPTCHA Enterprise). Enforcement is switched on in the Firebase
  // console only after this has been seen working on staging.
  const siteKey = process.env.REACT_APP_PENPAL_RECAPTCHA_SITE_KEY;
  if (siteKey) {
    if (process.env.NODE_ENV !== "production") {
      // Local development: Firebase prints a debug token in the console to register once.
      window.self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    initializeAppCheck(penpalApp, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true
    });
  }
  penpalAuth = getAuth(penpalApp);
  penpalDb = getFirestore(penpalApp);
  // Cloud Functions run in Frankfurt (europe-west3), next to the EU database.
  penpalFunctions = getFunctions(penpalApp, "europe-west3");
}

export { penpalAuth, penpalDb, penpalFunctions };
