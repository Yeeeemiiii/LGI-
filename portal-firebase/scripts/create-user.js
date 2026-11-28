// Creates (or updates) a portal account in the lgi-portal Firebase project and sets its role claim.
// Usage:   node scripts/create-user.js <userId> <tutor|admin|student> [--update]
// Needs:   GOOGLE_APPLICATION_CREDENTIALS = path to the service-account key (kept OUTSIDE the repo).
// The password is generated here and printed ONCE. Give it to the user securely; they should change it.
const admin = require('firebase-admin');
const crypto = require('node:crypto');

const PORTAL_EMAIL_DOMAIN = 'portal.lgimpact.org';   // must match src/components/auth/portalAuth.js
const ROLES = ['admin', 'tutor', 'student'];

// Same cleanup as the website's normaliseUserId.
const normalise = (s) => String(s).trim().toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').replace(/[^a-z0-9._-]/g, '');

function password() {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(14), (b) => chars[b % chars.length]).join('');
}

(async () => {
  const [rawId, role, flag] = process.argv.slice(2);
  if (!rawId || !ROLES.includes(role)) {
    console.error('Usage: node scripts/create-user.js <userId> <tutor|admin|student> [--update]');
    process.exit(1);
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the path of the service-account key first.');
    process.exit(1);
  }
  const userId = normalise(rawId);
  if (userId.length < 3) { console.error('User ID too short after cleanup: "' + userId + '"'); process.exit(1); }
  const email = userId + '@' + PORTAL_EMAIL_DOMAIN;

  admin.initializeApp({ projectId: 'lgi-portal' });
  if (admin.app().options.projectId !== 'lgi-portal') { console.error('Wrong project.'); process.exit(1); }
  const auth = admin.auth();

  let existing = null;
  try { existing = await auth.getUserByEmail(email); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }

  if (existing && flag !== '--update') {
    console.error('Account ' + userId + ' already exists. Use --update to reset its password and role.');
    process.exit(1);
  }
  const pw = password();
  const user = existing
    ? await auth.updateUser(existing.uid, { password: pw })
    : await auth.createUser({ email, password: pw, emailVerified: false, displayName: userId });
  await auth.setCustomUserClaims(user.uid, { role });

  console.log('\nDone. ' + (existing ? 'Updated' : 'Created') + ' account:');
  console.log('  User ID : ' + userId);
  console.log('  Role    : ' + role);
  console.log('  Password: ' + pw + '   (shown once, not stored anywhere)');
  console.log('The user signs in at https://lgimpact.org/login with the User ID and this password.\n');
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
