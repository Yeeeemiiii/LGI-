const admin = require('firebase-admin');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { makeApprove, requireAdmin, AppError } = require('./approve');

admin.initializeApp();
const approve = makeApprove(admin);

// Frankfurt, next to the eur3 Firestore. Callable by signed-in admins only.
exports.approveRegistration = onCall({ region: 'europe-west3', maxInstances: 5 }, async (request) => {
  try {
    const adminUid = requireAdmin(request);
    return await approve(request.data && request.data.registrationId, adminUid);
  } catch (e) {
    if (e instanceof AppError) throw new HttpsError(e.code, e.message);
    console.error('approveRegistration failed', e);
    throw new HttpsError('internal', 'Could not approve this registration. See the registration for details.');
  }
});
