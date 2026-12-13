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

admin.initializeApp();
setGlobalOptions({ region: 'europe-west3', maxInstances: 10 });

const ctx = () => ({ db: admin.firestore(), auth: admin.auth(), now: () => new Date(), rand: Math.random });

// App Check is checked here (not "enforced" in the console yet): callable requests without a valid token are
// rejected once ENFORCE_APP_CHECK=true is set for the function. Off by default so the emulator and first tests work.
const enforceAppCheck = process.env.ENFORCE_APP_CHECK === 'true';

function wrap(handler) {
  return onCall({ enforceAppCheck }, async (request) => {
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

exports.createTeacher = wrap(accounts.createTeacher);
exports.createReviewer = wrap(accounts.createReviewer);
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

exports.deliverDueLetters = onSchedule('every 15 minutes', async () => {
  const r = await letters.deliverDue(ctx());
  console.log('deliverDueLetters', JSON.stringify(r));
});
