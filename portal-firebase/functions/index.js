const admin = require('firebase-admin');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { makeApprove, requireAdmin, AppError } = require('./approve');
const { makeOps, requireRole } = require('./ops');
const { makeAccess, makeGmailSender } = require('./access');
const { defineSecret } = require('firebase-functions/params');

admin.initializeApp();
const approve = makeApprove(admin);
const ops = makeOps(admin);

// Mail goes out through a Gmail account with an app password. The password is a Firebase secret
// (set once with: npx firebase functions:secrets:set GMAIL_APP_PASSWORD --project lgi-portal).
const GMAIL_USER = 'langlopact@gmail.com';
const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');
const access = makeAccess(admin, {
  sendMail: (m) => makeGmailSender({ user: GMAIL_USER, password: GMAIL_APP_PASSWORD.value(), fromName: 'Languages for Growth and Impact' })(m),
});
const withMail = { ...{ region: 'europe-west3', maxInstances: 5 }, secrets: [GMAIL_APP_PASSWORD] };

// Frankfurt, next to the eur3 Firestore.
const base = { region: 'europe-west3', maxInstances: 5 };

const fail = (name, e) => {
  if (e instanceof AppError) throw new HttpsError(e.code, e.message);
  console.error(name + ' failed', e);
  throw new HttpsError('internal', 'Something went wrong. Please try again.');
};

// Signed-in callers only, and only with one of the allowed roles (custom claim).
const guarded = (name, roles, handler, opts = base) =>
  onCall(opts, async (request) => {
    try {
      const caller = requireRole(request, roles);
      return await handler(request.data || {}, caller);
    } catch (e) { return fail(name, e); }
  });

// Approving creates the login and then e-mails a one-time "set your password" link (no password is sent or shown).
exports.approveRegistration = onCall(withMail, async (request) => {
  try {
    const adminUid = requireAdmin(request);
    const id = request.data && request.data.registrationId;
    const approved = await approve(id, adminUid);
    return await access.afterApproval(id, approved);
  } catch (e) { return fail('approveRegistration', e); }
});

// Admin: a fresh link for an existing student or tutor (optionally to a typed e-mail address).
exports.sendSetupLink = onCall(withMail, async (request) => {
  try {
    requireAdmin(request);
    return await access.sendSetupLink(request.data || {});
  } catch (e) { return fail('sendSetupLink', e); }
});

// Public: the person who opened the link chooses a password.
exports.completePasswordSetup = onCall(
  { ...base, cors: ['https://lgimpact.org', 'https://www.lgimpact.org', 'https://lgi.netlify.app', 'http://localhost:3000'] },
  async (request) => {
    try { return await access.completePasswordSetup(request.data || {}); } catch (e) { return fail('completePasswordSetup', e); }
  }
);

// ---- administrators ----
// Creates the tutor, then e-mails a one-time set-password link (no password is created or shown). If no mail goes out, the link is shown to the admin once.
exports.createTutor = guarded('createTutor', ['admin'], async (d, c) => {
  const made = await ops.createTutor(d, c.uid);
  return access.sendSetupLink({ userId: made.userId });
}, withMail);
exports.resetPassword = guarded('resetPassword', ['admin'], (d) => ops.resetPassword(d));
exports.setUserDisabled = guarded('setUserDisabled', ['admin'], (d) => ops.setUserDisabled(d));
exports.createClass = guarded('createClass', ['admin'], (d) => ops.createClass(d));
exports.setClassTutor = guarded('setClassTutor', ['admin'], (d) => ops.setClassTutor(d));
exports.enrollStudent = guarded('enrollStudent', ['admin'], (d) => ops.enrollStudent(d));
exports.completeEnrollment = guarded('completeEnrollment', ['admin'], (d) => ops.completeEnrollment(d));
exports.issueCertificate = guarded('issueCertificate', ['admin'], (d, c) => ops.issueCertificate(d, c.uid));

// ---- tests: admins and tutors create them (tutors only for their own classes), students submit ----
exports.saveTest = guarded('saveTest', ['admin', 'tutor'], (d, c) => ops.saveTest(d, c));
exports.setTestPublished = guarded('setTestPublished', ['admin', 'tutor'], (d, c) => ops.setTestPublished(d, c));
exports.submitTest = guarded('submitTest', ['student'], (d, c) => ops.submitTest(d, c.uid));

// ---- public: the website's Enroll form (no sign-in; honeypot, validation and throttle inside) ----
exports.submitRegistration = onCall(
  { ...base, cors: ['https://lgimpact.org', 'https://www.lgimpact.org', 'https://lgi.netlify.app', 'http://localhost:3000'] },
  async (request) => {
    try { return await ops.submitRegistration(request.data); } catch (e) { return fail('submitRegistration', e); }
  }
);
