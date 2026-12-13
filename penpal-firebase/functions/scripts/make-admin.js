'use strict';
// One-off: give an EXISTING Firebase Auth account the admin role.
// Usage (from penpal-firebase/functions):
//   gcloud auth application-default login          (once; uses your own Google account, no key file)
//   node scripts/make-admin.js lgi-penpals-staging you@example.com
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const ALLOWED = ['lgi-penpals-staging', 'lgi-penpals'];
const [project, email] = process.argv.slice(2);
if (!ALLOWED.includes(project) || !email || !email.includes('@')) {
  console.error('Usage: node scripts/make-admin.js <lgi-penpals-staging|lgi-penpals> <email>');
  process.exit(1);
}

(async () => {
  initializeApp({ projectId: project });
  const user = await getAuth().getUserByEmail(email);
  await getAuth().setCustomUserClaims(user.uid, { role: 'admin' });
  const db = getFirestore();
  await db.doc(`users/${user.uid}`).set({
    role: 'admin', displayName: user.displayName || 'Admin', schoolId: '', country: '', ageGroup: 'adult', languagesLearning: [],
    status: 'active', trusted: false, trustedRevoked: false, approvedLetterCount: 0, flaggedLetterCount: 0,
    recentSends: [], testAccount: false, createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await db.collection('auditLog').add({ at: FieldValue.serverTimestamp(), actor: 'script', action: 'makeAdmin', target: user.uid, meta: {} });
  console.log(`OK: ${email} (${user.uid}) is now admin in ${project}. Sign out and in again to receive the new role.`);
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
