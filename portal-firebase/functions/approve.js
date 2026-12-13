// Core logic for approving a registration: creates the student's login and records.
// Kept free of firebase-functions so it can be tested on the emulator. The admin SDK is injected.
const DOMAIN = 'portal.lgimpact.org';   // must match src/components/auth/portalAuth.js

class AppError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Same cleanup as the website's normaliseUserId.
const normalise = (s) => String(s || '').trim().toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').replace(/[^a-z0-9._-]/g, '');

function generatePassword() {
  const crypto = require('node:crypto');
  const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(14), (b) => c[b % c.length]).join('');
}

// Only a signed-in admin (custom claim) may call the function.
function requireAdmin(request) {
  if (!request || !request.auth) throw new AppError('unauthenticated', 'Sign in first.');
  if (request.auth.token.role !== 'admin') throw new AppError('permission-denied', 'Admins only.');
  return request.auth.uid;
}

function makeApprove(admin) {
  const auth = admin.auth();
  const db = admin.firestore();
  const FieldValue = admin.firestore.FieldValue;

  return async function approveRegistration(registrationId, adminUid) {
    if (!registrationId || typeof registrationId !== 'string') throw new AppError('invalid-argument', 'registrationId is required.');
    const regRef = db.doc('registrations/' + registrationId);

    // Step 1 (transaction): validate, and claim the next student number exactly once.
    // The number is stored on the registration, so a retry after a failure reuses it.
    const { reg, number, classData } = await db.runTransaction(async (tx) => {
      const snap = await tx.get(regRef);
      if (!snap.exists) throw new AppError('not-found', 'Registration not found.');
      const r = snap.data();
      if (!['pending', 'failed'].includes(r.status)) throw new AppError('failed-precondition', 'Registration is already ' + r.status + '.');

      const first = normalise(r.firstName), last = normalise(r.lastName);
      if (!first || !last) throw new AppError('invalid-argument', 'First and last name are required.');
      if (!['minor', 'adult'].includes(r.ageGroup)) throw new AppError('invalid-argument', 'ageGroup must be "minor" or "adult".');
      if (r.ageGroup === 'minor') {
        const g = r.guardian || {};
        if (!g.name || !(g.email || g.phone)) throw new AppError('invalid-argument', 'A guardian name and email or phone are required for under-18s.');
      }

      let cls = null;
      if (r.classId) {
        const cSnap = await tx.get(db.doc('classes/' + r.classId));
        if (!cSnap.exists) throw new AppError('invalid-argument', 'Class "' + r.classId + '" does not exist.');
        cls = cSnap.data();
      }

      let n = r.studentNumber;
      if (!n) {
        const counterRef = db.doc('counters/students');
        const c = await tx.get(counterRef);
        n = (c.exists ? c.data().last : 0) + 1;
        tx.set(counterRef, { last: n });
      }
      tx.update(regRef, { status: 'processing', studentNumber: n });
      return { reg: r, number: n, classData: cls };
    });

    const userId = normalise(reg.firstName) + '.' + normalise(reg.lastName) + '.' + number;
    const email = userId + '@' + DOMAIN;
    const password = generatePassword();

    try {
      // Step 2: the login. A leftover account from a failed earlier attempt is reused.
      let user;
      try {
        user = await auth.createUser({ email, password, displayName: userId });
      } catch (e) {
        if (e.code !== 'auth/email-already-exists') throw e;
        user = await auth.getUserByEmail(email);
        if ((await db.doc('students/' + user.uid).get()).exists) throw new AppError('failed-precondition', 'An account for ' + userId + ' already exists.');
        await auth.updateUser(user.uid, { password });
      }
      await auth.setCustomUserClaims(user.uid, { role: 'student' });

      // Step 3: the records, in one batch.
      const batch = db.batch();
      const uid = user.uid;
      const tutorUid = classData && classData.tutorUid ? classData.tutorUid : null;
      batch.set(db.doc('students/' + uid), {
        firstName: String(reg.firstName).trim(), lastName: String(reg.lastName).trim(),
        studentNumber: number, username: userId, status: 'active', ageGroup: reg.ageGroup,
        tutorUids: tutorUid ? [tutorUid] : [], createdAt: FieldValue.serverTimestamp(),
      });
      if (reg.ageGroup === 'minor') batch.set(db.doc('studentPrivate/' + uid), { guardian: reg.guardian });
      if (reg.classId) {
        batch.set(db.doc('classes/' + reg.classId + '/members/' + uid), { active: true });
        batch.set(db.collection('students/' + uid + '/enrollments').doc(), {
          language: classData.language || reg.language || null, level: classData.level || reg.level || null,
          classId: reg.classId, tutorUid, status: 'active', startDate: new Date().toISOString().slice(0, 10),
        });
      }
      batch.update(regRef, { status: 'approved', studentUid: uid, username: userId, approvedBy: adminUid || null, approvedAt: FieldValue.serverTimestamp(), error: FieldValue.delete() });
      await batch.commit();

      return { userId, password, studentNumber: number };   // the password is returned once and never stored
    } catch (e) {
      await regRef.update({ status: 'failed', error: String(e.message || e).slice(0, 300) }).catch(() => {});
      throw e;
    }
  };
}

module.exports = { makeApprove, requireAdmin, AppError, normalise, generatePassword, DOMAIN };
