// Admin, test and registration operations for the LGI portal (project lgi-portal).
// Free of firebase-functions so everything is testable on the emulator; the admin SDK is injected.
const { AppError, normalise, generatePassword, DOMAIN } = require('./approve');

const today = () => new Date().toISOString().slice(0, 10);
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const emailOk = (v) => typeof v === 'string' && v.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

// request.auth.token.role must be one of the allowed roles; returns who is calling.
function requireRole(request, roles) {
  if (!request || !request.auth) throw new AppError('unauthenticated', 'Sign in first.');
  const role = request.auth.token.role;
  if (!roles.includes(role)) throw new AppError('permission-denied', 'Not allowed for your role.');
  return { uid: request.auth.uid, role };
}

function makeOps(admin) {
  const auth = admin.auth();
  const db = admin.firestore();
  const FV = admin.firestore.FieldValue;

  // tutorUids = every tutor who has taught the student (history included), so a tutor still sees past students.
  async function recomputeTutorUids(studentUid) {
    const snap = await db.collection('students/' + studentUid + '/enrollments').get();
    const uids = [...new Set(snap.docs.map((d) => d.data().tutorUid).filter(Boolean))];
    await db.doc('students/' + studentUid).update({ tutorUids: uids });
  }

  async function findManagedUser(userId) {
    const id = normalise(userId);
    if (id.length < 3) throw new AppError('invalid-argument', 'A user ID is required.');
    let user;
    try { user = await auth.getUserByEmail(id + '@' + DOMAIN); }
    catch (e) { if (e.code === 'auth/user-not-found') throw new AppError('not-found', 'No account ' + id + '.'); throw e; }
    const role = (user.customClaims || {}).role;
    if (!['tutor', 'student'].includes(role)) throw new AppError('permission-denied', 'Only tutor and student accounts can be changed here.');
    return { user, role, id };
  }

  async function needDoc(path, what) {
    const snap = await db.doc(path).get();
    if (!snap.exists) throw new AppError('not-found', what + ' not found.');
    return snap;
  }

  // ---------- tutors and accounts ----------
  async function createTutor({ userId, name, languages, email }, adminUid) {
    const id = normalise(userId);
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(id)) throw new AppError('invalid-argument', 'User ID: 3 to 40 letters, digits, dots, dashes.');
    const nm = str(name, 100);
    if (!nm) throw new AppError('invalid-argument', 'The tutor\'s name is required.');
    const langs = Array.isArray(languages) ? languages.map((l) => str(l, 30)).filter(Boolean).slice(0, 10) : [];
    let contactEmail = null;
    if (email !== undefined && email !== null && String(email).trim() !== '') {
      const em = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 200) throw new AppError('invalid-argument', 'That e-mail address does not look right.');
      contactEmail = em;
    }
    // The account starts with a random internal password that nobody sees; the tutor chooses their own through a one-time link.
    const password = generatePassword();
    let user;
    try { user = await auth.createUser({ email: id + '@' + DOMAIN, password, displayName: id }); }
    catch (e) { if (e.code === 'auth/email-already-exists') throw new AppError('failed-precondition', 'The user ID ' + id + ' is already taken.'); throw e; }
    await auth.setCustomUserClaims(user.uid, { role: 'tutor' });
    await db.doc('tutors/' + user.uid).set({ userId: id, name: nm, languages: langs, status: 'active', contactEmail, createdAt: FV.serverTimestamp(), createdBy: adminUid || null });
    return { userId: id };
  }

  async function resetPassword({ userId }) {
    const { user, id } = await findManagedUser(userId);
    const password = generatePassword();
    await auth.updateUser(user.uid, { password });
    await auth.revokeRefreshTokens(user.uid);
    return { userId: id, password };
  }

  async function setUserDisabled({ userId, disabled }) {
    if (typeof disabled !== 'boolean') throw new AppError('invalid-argument', 'disabled must be true or false.');
    const { user, role, id } = await findManagedUser(userId);
    await auth.updateUser(user.uid, { disabled });
    if (disabled) await auth.revokeRefreshTokens(user.uid);
    const status = disabled ? 'disabled' : 'active';
    await db.doc((role === 'tutor' ? 'tutors/' : 'students/') + user.uid).set({ status }, { merge: true });
    return { userId: id, disabled };
  }

  // ---------- classes and enrollments ----------
  async function createClass({ language, level, term, tutorUid }) {
    const lang = str(language, 30), tm = str(term, 40);
    if (!lang) throw new AppError('invalid-argument', 'A language is required.');
    if (!LEVELS.includes(level)) throw new AppError('invalid-argument', 'Level must be one of ' + LEVELS.join(', ') + '.');
    const tutor = await needDoc('tutors/' + tutorUid, 'Tutor');
    if (tutor.data().status !== 'active') throw new AppError('failed-precondition', 'That tutor is disabled.');
    const ref = db.collection('classes').doc();
    await ref.set({ language: lang, level, term: tm, tutorUid, createdAt: FV.serverTimestamp() });
    return { classId: ref.id };
  }

  async function setClassTutor({ classId, tutorUid }) {
    await needDoc('classes/' + classId, 'Class');
    const tutor = await needDoc('tutors/' + tutorUid, 'Tutor');
    if (tutor.data().status !== 'active') throw new AppError('failed-precondition', 'That tutor is disabled.');
    await db.doc('classes/' + classId).update({ tutorUid });
    const members = await db.collection('classes/' + classId + '/members').get();
    let updated = 0;
    for (const m of members.docs) {
      const enr = await db.collection('students/' + m.id + '/enrollments').where('classId', '==', classId).where('status', '==', 'active').get();
      if (enr.empty) continue;
      for (const e of enr.docs) await e.ref.update({ tutorUid });
      await recomputeTutorUids(m.id);
      updated += 1;
    }
    return { updatedStudents: updated };
  }

  async function enrollStudent({ studentUid, classId }) {
    const student = await needDoc('students/' + studentUid, 'Student');
    if (student.data().status === 'disabled') throw new AppError('failed-precondition', 'That student account is disabled.');
    const cls = (await needDoc('classes/' + classId, 'Class')).data();
    const dup = await db.collection('students/' + studentUid + '/enrollments').where('classId', '==', classId).where('status', '==', 'active').get();
    if (!dup.empty) throw new AppError('failed-precondition', 'The student is already active in this class.');
    const ref = db.collection('students/' + studentUid + '/enrollments').doc();
    await ref.set({ language: cls.language || null, level: cls.level || null, classId, tutorUid: cls.tutorUid || null, status: 'active', startDate: today() });
    await db.doc('classes/' + classId + '/members/' + studentUid).set({ active: true });
    await recomputeTutorUids(studentUid);
    return { enrollmentId: ref.id };
  }

  // Finishing a level never creates a new account: the enrollment is closed, the old results stay readable.
  async function completeEnrollment({ studentUid, enrollmentId }) {
    const ref = db.doc('students/' + studentUid + '/enrollments/' + enrollmentId);
    const snap = await needDoc(ref.path, 'Enrollment');
    if (snap.data().status !== 'active') throw new AppError('failed-precondition', 'This level is already ' + snap.data().status + '.');
    await ref.update({ status: 'completed', endDate: today() });
    if (snap.data().classId) await db.doc('classes/' + snap.data().classId + '/members/' + studentUid).set({ active: false }, { merge: true });
    return { ok: true };
  }

  async function issueCertificate({ studentUid, enrollmentId }, adminUid) {
    const eRef = db.doc('students/' + studentUid + '/enrollments/' + enrollmentId);
    const cRef = db.doc('students/' + studentUid + '/certificates/' + enrollmentId);
    const sRef = db.doc('students/' + studentUid);
    const counterRef = db.doc('counters/certificates');
    return db.runTransaction(async (tx) => {
      const [e, c, s, k] = await Promise.all([tx.get(eRef), tx.get(cRef), tx.get(sRef), tx.get(counterRef)]);
      if (!e.exists || !s.exists) throw new AppError('not-found', 'Student or enrollment not found.');
      if (e.data().status !== 'completed') throw new AppError('failed-precondition', 'Complete the level before issuing a certificate.');
      if (c.exists) throw new AppError('failed-precondition', 'A certificate was already issued for this level.');
      const n = (k.exists ? k.data().last : 0) + 1;
      const certNo = 'LGI-' + new Date().getFullYear() + '-' + String(n).padStart(6, '0');
      tx.set(counterRef, { last: n });
      // The certificate carries the full name (the one place the surname is shown to the student).
      tx.set(cRef, {
        certNo, enrollmentId, firstName: s.data().firstName, lastName: s.data().lastName,
        language: e.data().language || null, level: e.data().level || null,
        completionDate: e.data().endDate || today(), issuedAt: FV.serverTimestamp(), issuedBy: adminUid || null,
      });
      return { certNo };
    });
  }

  // ---------- tests (multiple choice, marked on the server) ----------
  async function canManageClass(classId, caller) {
    const cls = (await needDoc('classes/' + classId, 'Class')).data();
    if (caller.role === 'admin') return cls;
    if (caller.role === 'tutor' && cls.tutorUid === caller.uid) return cls;
    throw new AppError('permission-denied', 'You can only manage tests of your own classes.');
  }

  async function saveTest({ classId, title, questions, published }, caller) {
    await canManageClass(classId, caller);
    const t = str(title, 120);
    if (!t) throw new AppError('invalid-argument', 'A title is required.');
    if (!Array.isArray(questions) || questions.length < 1 || questions.length > 50) throw new AppError('invalid-argument', 'A test needs 1 to 50 questions.');
    const qs = [], answers = [];
    questions.forEach((q, i) => {
      const text = str(q && q.text, 500);
      const options = Array.isArray(q && q.options) ? q.options.map((o) => str(o, 200)) : [];
      const ci = q && q.correctIndex;
      if (!text) throw new AppError('invalid-argument', 'Question ' + (i + 1) + ' has no text.');
      if (options.length < 2 || options.length > 6 || options.some((o) => !o)) throw new AppError('invalid-argument', 'Question ' + (i + 1) + ' needs 2 to 6 non-empty options.');
      if (!Number.isInteger(ci) || ci < 0 || ci >= options.length) throw new AppError('invalid-argument', 'Question ' + (i + 1) + ' needs a correct option.');
      qs.push({ text, options }); answers.push(ci);
    });
    const ref = db.collection('tests').doc();
    const batch = db.batch();
    batch.set(ref, { classId, title: t, published: published === true, questions: qs, maxScore: qs.length, createdBy: caller.uid, createdAt: FV.serverTimestamp() });
    batch.set(db.doc('testKeys/' + ref.id), { answers });   // no client can read this
    await batch.commit();
    return { testId: ref.id };
  }

  async function setTestPublished({ testId, published }, caller) {
    if (typeof published !== 'boolean') throw new AppError('invalid-argument', 'published must be true or false.');
    const test = (await needDoc('tests/' + testId, 'Test')).data();
    await canManageClass(test.classId, caller);
    await db.doc('tests/' + testId).update({ published });
    return { ok: true };
  }

  async function submitTest({ testId, answers }, studentUid) {
    const test = (await needDoc('tests/' + testId, 'Test')).data();
    if (test.published !== true) throw new AppError('failed-precondition', 'This test is not open.');
    const member = await db.doc('classes/' + test.classId + '/members/' + studentUid).get();
    if (!member.exists || member.data().active !== true) throw new AppError('permission-denied', 'You are not enrolled in this class.');
    if (!Array.isArray(answers) || answers.length !== test.questions.length) throw new AppError('invalid-argument', 'Answer every question.');
    const key = (await needDoc('testKeys/' + testId, 'Answer key')).data().answers;
    const clean = answers.map((a) => (Number.isInteger(a) ? a : -1));
    const score = clean.reduce((n, a, i) => n + (a === key[i] ? 1 : 0), 0);
    const enr = await db.collection('students/' + studentUid + '/enrollments').where('classId', '==', test.classId).where('status', '==', 'active').limit(1).get();
    if (enr.empty) throw new AppError('failed-precondition', 'No active enrollment for this class.');
    const subRef = db.doc('submissions/' + testId + '_' + studentUid);   // one attempt per student and test
    const resRef = db.collection(enr.docs[0].ref.path + '/results').doc();
    const batch = db.batch();
    batch.create(subRef, { studentUid, testId, classId: test.classId, answers: clean, score, maxScore: test.maxScore, submittedAt: FV.serverTimestamp() });
    batch.set(resRef, { source: 'auto', title: test.title, score, maxScore: test.maxScore, testId, updatedAt: FV.serverTimestamp() });
    try { await batch.commit(); }
    catch (e) {
      if (e.code === 6 || /already exists/i.test(String(e.message))) throw new AppError('failed-precondition', 'You have already submitted this test.');
      throw e;
    }
    return { score, maxScore: test.maxScore };
  }

  // ---------- public website registration (no sign-in) ----------
  async function submitRegistration(d) {
    d = d || {};
    if (d.website) return { ok: true };   // honeypot: real people never fill this hidden field
    const firstName = str(d.firstName, 60), lastName = str(d.lastName, 60);
    if (!firstName || !lastName) throw new AppError('invalid-argument', 'First and last name are required.');
    if (!['adult', 'minor'].includes(d.ageGroup)) throw new AppError('invalid-argument', 'Age group is required.');
    if (!emailOk(d.email)) throw new AppError('invalid-argument', 'A valid email address is required.');
    if (d.privacyAccepted !== true) throw new AppError('invalid-argument', 'The privacy policy must be accepted.');
    const reg = {
      firstName, lastName, ageGroup: d.ageGroup, status: 'pending', source: 'website',
      contactEmail: d.email, contactPhone: str(d.phone, 40),
      language: str(d.language, 30), level: str(d.level, 20), schedule: str(d.schedule, 60),
      consent: { privacy: true, guardian: d.guardianConsent === true }, createdAt: FV.serverTimestamp(),
    };
    if (d.ageGroup === 'minor') {
      const gn = str(d.guardianName, 100);
      if (!gn || !emailOk(d.guardianEmail)) throw new AppError('invalid-argument', 'Guardian name and a valid guardian email are required.');
      if (d.guardianConsent !== true) throw new AppError('invalid-argument', 'Guardian consent is required for applicants under 18.');
      reg.guardian = { name: gn, email: d.guardianEmail, phone: '' };
    }
    // Simple throttle against floods: at most 40 website registrations per hour.
    const since = admin.firestore.Timestamp.fromMillis(Date.now() - 3600 * 1000);
    const recent = await db.collection('registrations').where('createdAt', '>=', since).count().get();
    if (recent.data().count >= 40) throw new AppError('resource-exhausted', 'Too many applications right now. Please try again later or email info@lgifoundation.org.');
    await db.collection('registrations').add(reg);
    return { ok: true };
  }

  return {
    createTutor, resetPassword, setUserDisabled, createClass, setClassTutor, enrollStudent, completeEnrollment,
    issueCertificate, saveTest, setTestPublished, submitTest, submitRegistration,
  };
}

module.exports = { makeOps, requireRole };
