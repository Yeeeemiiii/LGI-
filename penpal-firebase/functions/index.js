'use strict';
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const { AppError } = require('./lib/errors');
const { callerFrom } = require('./lib/common');
const accounts = require('./lib/accounts');
const matching = require('./lib/matching');
const letters = require('./lib/letters');
const { defineSecret } = require('firebase-functions/params');
const { makeGmailSender } = require('./lib/mail');

admin.initializeApp();
setGlobalOptions({ region: 'europe-west3', maxInstances: 10 });

// Mail: Gmail account + app password kept as a Firebase secret. Set once per project:
//   npx firebase functions:secrets:set GMAIL_APP_PASSWORD --project lgi-penpals-staging   (and lgi-penpals)
const GMAIL_USER = 'langlopact@gmail.com';
const GMAIL_APP_PASSWORD = defineSecret('GMAIL_APP_PASSWORD');
const sendMail = (m) => makeGmailSender({ user: GMAIL_USER, password: GMAIL_APP_PASSWORD.value(), fromName: 'LGI Penpals' })(m);

const ctx = () => ({ db: admin.firestore(), auth: admin.auth(), now: () => new Date(), rand: Math.random, sendMail });

// App Check is checked here (not "enforced" in the console yet): callable requests without a valid token are
// rejected once ENFORCE_APP_CHECK=true is set for the function. Off by default so the emulator and first tests work.
const enforceAppCheck = process.env.ENFORCE_APP_CHECK === 'true';

function wrap(handler, opts = {}) {
  return onCall({ enforceAppCheck, ...opts }, async (request) => {
    try {
      return await handler(ctx(), callerFrom(request), request.data || {});
    } catch (e) {
      if (e instanceof AppError) throw new HttpsError(e.code, e.message, e.details);
      if (e instanceof HttpsError) throw e;
      console.error(e);
      throw new HttpsError('internal', 'Something went wrong. Please try again.');
    }
  });
}

const withMail = { secrets: [GMAIL_APP_PASSWORD] };
exports.createTeacher = wrap(accounts.createTeacher, withMail);
exports.createReviewer = wrap(accounts.createReviewer, withMail);
exports.resendSetupLink = wrap(accounts.resendSetupLink, withMail);
exports.createStudent = wrap(accounts.createStudent);
exports.resetStudentPassword = wrap(accounts.resetStudentPassword);
exports.registerMember = wrap(accounts.registerMember);
exports.setStaffRole = wrap(accounts.setStaffRole);
exports.setTrusted = wrap(accounts.setTrusted);
exports.requestPenpal = wrap(matching.requestPenpal);
exports.respondToPairing = wrap(matching.respondToPairing);
exports.endPairing = wrap(matching.endPairing);
exports.submitDraft = wrap(letters.submitDraft);
exports.teacherReview = wrap(letters.teacherReview);
exports.lgiReview = wrap(letters.lgiReview);
exports.reportLetter = wrap(letters.reportLetter);
exports.resolveReport = wrap(letters.resolveReport);

exports.deliverDueLetters = onSchedule('every 15 minutes', async () => {
  const r = await letters.deliverDue(ctx());
  console.log('deliverDueLetters', JSON.stringify(r));
});
