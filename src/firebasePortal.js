// Second Firebase app: the student/tutor portal (project lgi-portal, EU).
// Kept separate from src/firebase.js, which serves the public website and blog (project lgi-foundation).
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

const portalConfig = {
  apiKey: process.env.REACT_APP_PORTAL_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_PORTAL_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_PORTAL_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_PORTAL_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_PORTAL_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_PORTAL_FIREBASE_APP_ID
};

// If the env vars are missing (for example on a deploy that does not have them yet),
// the portal is switched off instead of crashing the whole website.
export const portalConfigured = Boolean(portalConfig.apiKey && portalConfig.projectId);

let portalAuth = null;
let portalDb = null;
let portalFunctions = null;

if (portalConfigured) {
  // Named app so it never clashes with the default (website) app.
  const portalApp = initializeApp(portalConfig, "portal");
  portalAuth = getAuth(portalApp);
  portalDb = getFirestore(portalApp);
  // Cloud Functions run in Frankfurt (europe-west3), next to the EU Firestore.
  portalFunctions = getFunctions(portalApp, "europe-west3");
} else {
  console.warn("Portal Firebase config is missing: the student/tutor portal is disabled.");
}

export { portalAuth, portalDb, portalFunctions };
