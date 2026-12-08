// Third Firebase app: the penpal letter-exchange platform (own EU project, kept apart from
// the website (src/firebase.js) and the student portal (src/firebasePortal.js)).
// Staging first: lgi-penpals-staging. The production project gets its own values later.
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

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

if (penpalConfigured) {
  // Named app so it never clashes with the default (website) app or the portal app.
  const penpalApp = initializeApp(penpalConfig, "penpal");
  penpalAuth = getAuth(penpalApp);
  penpalDb = getFirestore(penpalApp);
}

export { penpalAuth, penpalDb };
