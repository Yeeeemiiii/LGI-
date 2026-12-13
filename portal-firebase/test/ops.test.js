// Tests for functions/ops.js against the Auth + Firestore emulators (run via: npm test).
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { makeApprove } = require('../functions/approve');
const { makeOps, requireRole } = require('../functions/ops');

const PROJECT = 'demo-lgi-portal';
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const auth = admin.auth();
const approve = makeApprove(admin);
const ops = makeOps(admin);
const D = '@portal.lgimpact.org';

const wipe = async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
};
const fails = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });
const uidOf = async (id) => (await auth.getUserByEmail(id + D)).uid;

async function mkTutor(id, name = 'Tutor ' + id) { await ops.createTutor({ userId: id, name, languages: ['German'] }, 'adm'); return uidOf(id); }
async function mkClass(tutorUid, level = 'A1') { return (await ops.createClass({ language: 'German', level, term: '2026', tutorUid })).classId; }
async function mkStudent(first, last, classId) {
  const reg = await db.collection('registrations').add({ firstName: first, lastName: last, ageGroup: 'adult', status: 'pending', ...(classId ? { classId } : {}) });
  const out = await approve(reg.id, 'adm');
  return { ...out, uid: await uidOf(out.userId) };
}
const activeEnr = async (uid, classId) => (await db.collection(`students/${uid}/enrollments`).where('classId', '==', classId).where('status', '==', 'active').get()).docs[0];

before(() => { assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST, 'run through npm test (emulators)'); });
beforeEach(wipe);
after(() => admin.app().delete());

test('requireRole: signed-out and wrong roles are refused', () => {
  assert.throws(() => requireRole({}, ['admin']), (e) => e.code === 'unauthenticated');
  assert.throws(() => requireRole({ auth: { uid: 'x', token: { role: 'student' } } }, ['admin', 'tutor']), (e) => e.code === 'permission-denied');
  assert.deepEqual(requireRole({ auth: { uid: 'x', token: { role: 'tutor' } } }, ['admin', 'tutor']), { uid: 'x', role: 'tutor' });
});

// ---------- tutors and accounts ----------
test('createTutor: login with tutor role, tutors record, no password returned; duplicates, bad ids and bad e-mail refused', async () => {
  const out = await ops.createTutor({ userId: 'Ọlá.Tutor', name: ' Ola Tutor ', languages: ['German', 'French'], email: ' Ola@Example.com ' }, 'adm1');
  assert.equal(out.userId, 'ola.tutor');
  assert.ok(!('password' in out), 'a tutor password is never returned');
  const u = await auth.getUserByEmail('ola.tutor' + D);
  assert.equal(u.customClaims.role, 'tutor');
  const t = (await db.doc('tutors/' + u.uid).get()).data();
  assert.equal(t.name, 'Ola Tutor'); assert.equal(t.status, 'active'); assert.deepEqual(t.languages, ['German', 'French']);
  assert.equal(t.contactEmail, 'ola@example.com');
  await fails(ops.createTutor({ userId: 'ola.tutor', name: 'X' }, 'adm1'), 'failed-precondition');
  await fails(ops.createTutor({ userId: 'a', name: 'X' }, 'adm1'), 'invalid-argument');
  await fails(ops.createTutor({ userId: 'valid.id', name: '  ' }, 'adm1'), 'invalid-argument');
  await fails(ops.createTutor({ userId: 'valid.id', name: 'X', email: 'not-an-email' }, 'adm1'), 'invalid-argument');
  await assert.rejects(auth.getUserByEmail('valid.id' + D), 'a refused e-mail must not leave an account behind');
  const noMail = await ops.createTutor({ userId: 'no.mail', name: 'No Mail' }, 'adm1');
  assert.equal(noMail.userId, 'no.mail');
  assert.equal((await db.doc('tutors/' + (await uidOf('no.mail'))).get()).data().contactEmail, null);
});

test('resetPassword: new password for tutor and student; admin accounts are refused', async () => {
  await mkTutor('tut.one');
  const a = await ops.resetPassword({ userId: 'tut.one' });
  const b = await ops.resetPassword({ userId: 'tut.one' });
  assert.notEqual(a.password, b.password);
  const s = await mkStudent('Jo', 'Mueller');
  assert.equal((await ops.resetPassword({ userId: s.userId })).userId, s.userId);
  const adm = await auth.createUser({ email: 'lgi.admin' + D, password: 'x'.repeat(12) });
  await auth.setCustomUserClaims(adm.uid, { role: 'admin' });
  await fails(ops.resetPassword({ userId: 'lgi.admin' }), 'permission-denied');
  await fails(ops.resetPassword({ userId: 'nobody.here' }), 'not-found');
});

test('setUserDisabled: disables and re-enables login and records the status', async () => {
  const tUid = await mkTutor('tut.two');
  await ops.setUserDisabled({ userId: 'tut.two', disabled: true });
  assert.equal((await auth.getUser(tUid)).disabled, true);
  assert.equal((await db.doc('tutors/' + tUid).get()).data().status, 'disabled');
  await ops.setUserDisabled({ userId: 'tut.two', disabled: false });
  assert.equal((await auth.getUser(tUid)).disabled, false);
  const s = await mkStudent('Jo', 'Mueller');
  await ops.setUserDisabled({ userId: s.userId, disabled: true });
  assert.equal((await db.doc('students/' + s.uid).get()).data().status, 'disabled');
  await fails(ops.setUserDisabled({ userId: s.userId, disabled: 'yes' }), 'invalid-argument');
});

// ---------- classes and enrollments ----------
test('createClass: validates level and refuses a missing or disabled tutor', async () => {
  const t = await mkTutor('tut.cls');
  const id = await mkClass(t);
  assert.equal((await db.doc('classes/' + id).get()).data().tutorUid, t);
  await fails(ops.createClass({ language: 'German', level: 'Z9', tutorUid: t }), 'invalid-argument');
  await fails(ops.createClass({ language: 'German', level: 'A1', tutorUid: 'nope' }), 'not-found');
  await ops.setUserDisabled({ userId: 'tut.cls', disabled: true });
  await fails(ops.createClass({ language: 'German', level: 'A1', tutorUid: t }), 'failed-precondition');
});

test('level change: complete A1, enrol in A2 with the same account; history, members and tutorUids follow', async () => {
  const tA = await mkTutor('tut.a'), tB = await mkTutor('tut.b');
  const a1 = await mkClass(tA, 'A1'), a2 = await mkClass(tB, 'A2');
  const s = await mkStudent('Jo', 'Mueller', a1);
  assert.deepEqual((await db.doc('students/' + s.uid).get()).data().tutorUids, [tA]);

  const e1 = await activeEnr(s.uid, a1);
  await ops.completeEnrollment({ studentUid: s.uid, enrollmentId: e1.id });
  assert.equal((await db.doc(e1.ref.path).get()).data().status, 'completed');
  assert.equal((await db.doc(`classes/${a1}/members/${s.uid}`).get()).data().active, false);
  await fails(ops.completeEnrollment({ studentUid: s.uid, enrollmentId: e1.id }), 'failed-precondition');

  const { enrollmentId } = await ops.enrollStudent({ studentUid: s.uid, classId: a2 });
  const e2 = (await db.doc(`students/${s.uid}/enrollments/${enrollmentId}`).get()).data();
  assert.equal(e2.level, 'A2'); assert.equal(e2.tutorUid, tB); assert.equal(e2.status, 'active');
  assert.equal((await db.doc(`classes/${a2}/members/${s.uid}`).get()).data().active, true);
  assert.deepEqual((await db.doc('students/' + s.uid).get()).data().tutorUids.sort(), [tA, tB].sort());
  assert.equal((await db.collection(`students/${s.uid}/enrollments`).get()).size, 2);
  await fails(ops.enrollStudent({ studentUid: s.uid, classId: a2 }), 'failed-precondition');
  assert.equal((await auth.listUsers()).users.filter((u) => u.email.startsWith('jo.mueller')).length, 1, 'still one account');
});

test('setClassTutor: active enrollments move to the new tutor, completed ones keep the old one', async () => {
  const tA = await mkTutor('tut.a'), tB = await mkTutor('tut.b');
  const cls = await mkClass(tA);
  const s1 = await mkStudent('Jo', 'Mueller', cls), s2 = await mkStudent('Ola', 'Ade', cls);
  const done = await activeEnr(s2.uid, cls);
  await ops.completeEnrollment({ studentUid: s2.uid, enrollmentId: done.id });
  const out = await ops.setClassTutor({ classId: cls, tutorUid: tB });
  assert.equal(out.updatedStudents, 1);
  assert.equal((await db.doc('classes/' + cls).get()).data().tutorUid, tB);
  assert.equal((await db.doc(`students/${s1.uid}/enrollments/${(await db.collection(`students/${s1.uid}/enrollments`).get()).docs[0].id}`).get()).data().tutorUid, tB);
  assert.deepEqual((await db.doc('students/' + s1.uid).get()).data().tutorUids, [tB]);
  assert.equal((await db.doc(done.ref.path).get()).data().tutorUid, tA, 'completed enrollment keeps its tutor');
});

// ---------- certificates ----------
test('issueCertificate: only for completed levels, numbered, one per level', async () => {
  const t = await mkTutor('tut.c');
  const a1 = await mkClass(t, 'A1'), a2 = await mkClass(t, 'A2');
  const s = await mkStudent('Ọlá', 'Adé', a1);
  const e1 = await activeEnr(s.uid, a1);
  await fails(ops.issueCertificate({ studentUid: s.uid, enrollmentId: e1.id }, 'adm1'), 'failed-precondition');
  await ops.completeEnrollment({ studentUid: s.uid, enrollmentId: e1.id });
  const c = await ops.issueCertificate({ studentUid: s.uid, enrollmentId: e1.id }, 'adm1');
  assert.match(c.certNo, /^LGI-\d{4}-000001$/);
  const cert = (await db.doc(`students/${s.uid}/certificates/${e1.id}`).get()).data();
  assert.equal(cert.firstName, 'Ọlá'); assert.equal(cert.lastName, 'Adé'); assert.equal(cert.level, 'A1'); assert.equal(cert.issuedBy, 'adm1');
  await fails(ops.issueCertificate({ studentUid: s.uid, enrollmentId: e1.id }, 'adm1'), 'failed-precondition');
  const { enrollmentId } = await ops.enrollStudent({ studentUid: s.uid, classId: a2 });
  await ops.completeEnrollment({ studentUid: s.uid, enrollmentId });
  assert.match((await ops.issueCertificate({ studentUid: s.uid, enrollmentId }, 'adm1')).certNo, /000002$/);
});

// ---------- tests and marking ----------
const QS = [
  { text: 'Hallo means?', options: ['Hello', 'Bye', 'Thanks'], correctIndex: 0 },
  { text: 'Danke means?', options: ['Sorry', 'Thanks'], correctIndex: 1 },
  { text: 'Tschüss means?', options: ['Bye', 'Hello', 'Please', 'Yes'], correctIndex: 0 },
];

test('saveTest: tutor of the class or admin; other tutors, empty or broken tests refused; key stored apart', async () => {
  const tA = await mkTutor('tut.a'), tB = await mkTutor('tut.b');
  const cls = await mkClass(tA);
  const { testId } = await ops.saveTest({ classId: cls, title: ' Unit 1 ', questions: QS, published: true }, { uid: tA, role: 'tutor' });
  const test_ = (await db.doc('tests/' + testId).get()).data();
  assert.equal(test_.title, 'Unit 1'); assert.equal(test_.maxScore, 3); assert.equal(test_.published, true);
  assert.ok(!JSON.stringify(test_).includes('correctIndex'), 'questions carry no answers');
  assert.deepEqual((await db.doc('testKeys/' + testId).get()).data().answers, [0, 1, 0]);
  await ops.saveTest({ classId: cls, title: 'By admin', questions: QS }, { uid: 'adm1', role: 'admin' });
  await fails(ops.saveTest({ classId: cls, title: 'X', questions: QS }, { uid: tB, role: 'tutor' }), 'permission-denied');
  await fails(ops.saveTest({ classId: cls, title: '', questions: QS }, { uid: tA, role: 'tutor' }), 'invalid-argument');
  await fails(ops.saveTest({ classId: cls, title: 'X', questions: [] }, { uid: tA, role: 'tutor' }), 'invalid-argument');
  await fails(ops.saveTest({ classId: cls, title: 'X', questions: [{ text: 'Q', options: ['a'], correctIndex: 0 }] }, { uid: tA, role: 'tutor' }), 'invalid-argument');
  await fails(ops.saveTest({ classId: cls, title: 'X', questions: [{ text: 'Q', options: ['a', 'b'], correctIndex: 5 }] }, { uid: tA, role: 'tutor' }), 'invalid-argument');
  await fails(ops.setTestPublished({ testId, published: false }, { uid: tB, role: 'tutor' }), 'permission-denied');
  await ops.setTestPublished({ testId, published: false }, { uid: tA, role: 'tutor' });
  assert.equal((await db.doc('tests/' + testId).get()).data().published, false);
});

test('submitTest: marks on the server, writes an auto result to the active enrollment, one attempt only', async () => {
  const t = await mkTutor('tut.a');
  const cls = await mkClass(t);
  const s = await mkStudent('Jo', 'Mueller', cls);
  const { testId } = await ops.saveTest({ classId: cls, title: 'Unit 1', questions: QS, published: true }, { uid: t, role: 'tutor' });
  const out = await ops.submitTest({ testId, answers: [0, 1, 2] }, s.uid);
  assert.deepEqual(out, { score: 2, maxScore: 3 });
  const enr = await activeEnr(s.uid, cls);
  const res = (await db.collection(enr.ref.path + '/results').get()).docs.map((d) => d.data());
  assert.equal(res.length, 1);
  assert.equal(res[0].source, 'auto'); assert.equal(res[0].score, 2); assert.equal(res[0].title, 'Unit 1'); assert.equal(res[0].testId, testId);
  const sub = (await db.doc(`submissions/${testId}_${s.uid}`).get()).data();
  assert.equal(sub.score, 2); assert.deepEqual(sub.answers, [0, 1, 2]);
  await fails(ops.submitTest({ testId, answers: [0, 1, 0] }, s.uid), 'failed-precondition');   // no second try
  assert.equal((await db.collection(enr.ref.path + '/results').get()).size, 1);
});

test('submitTest: unpublished, wrong class, wrong answer count, completed class are refused', async () => {
  const t = await mkTutor('tut.a');
  const c1 = await mkClass(t), c2 = await mkClass(t, 'A2');
  const s = await mkStudent('Jo', 'Mueller', c1);
  const other = await mkStudent('Ola', 'Ade', c2);
  const open = (await ops.saveTest({ classId: c1, title: 'Open', questions: QS, published: true }, { uid: t, role: 'tutor' })).testId;
  const draft = (await ops.saveTest({ classId: c1, title: 'Draft', questions: QS, published: false }, { uid: t, role: 'tutor' })).testId;
  await fails(ops.submitTest({ testId: draft, answers: [0, 1, 0] }, s.uid), 'failed-precondition');
  await fails(ops.submitTest({ testId: open, answers: [0, 1, 0] }, other.uid), 'permission-denied');
  await fails(ops.submitTest({ testId: open, answers: [0, 1] }, s.uid), 'invalid-argument');
  await fails(ops.submitTest({ testId: 'nope', answers: [] }, s.uid), 'not-found');
  const e = await activeEnr(s.uid, c1);
  await ops.completeEnrollment({ studentUid: s.uid, enrollmentId: e.id });
  await fails(ops.submitTest({ testId: open, answers: [0, 1, 0] }, s.uid), 'permission-denied');
});

// ---------- public registration ----------
const REG = { firstName: 'Ola', lastName: 'Ade', ageGroup: 'adult', email: 'ola@example.com', phone: '+234', language: 'German', level: 'A1', schedule: 'Weekday Evenings', privacyAccepted: true };

test('submitRegistration: adult is stored as pending with consent and contact', async () => {
  assert.deepEqual(await ops.submitRegistration(REG), { ok: true });
  const docs = (await db.collection('registrations').get()).docs.map((d) => d.data());
  assert.equal(docs.length, 1);
  assert.equal(docs[0].status, 'pending'); assert.equal(docs[0].source, 'website'); assert.equal(docs[0].contactEmail, 'ola@example.com');
  assert.equal(docs[0].consent.privacy, true); assert.equal(docs[0].language, 'German');
  assert.ok(!('dob' in docs[0]), 'no birth date is stored');
});

test('submitRegistration: minors need guardian name, email and consent; later approval stores the guardian', async () => {
  const minor = { ...REG, ageGroup: 'minor' };
  await fails(ops.submitRegistration(minor), 'invalid-argument');
  await fails(ops.submitRegistration({ ...minor, guardianName: 'Parent', guardianEmail: 'bad' , guardianConsent: true }), 'invalid-argument');
  await fails(ops.submitRegistration({ ...minor, guardianName: 'Parent', guardianEmail: 'p@example.com', guardianConsent: false }), 'invalid-argument');
  await ops.submitRegistration({ ...minor, guardianName: 'Parent', guardianEmail: 'p@example.com', guardianConsent: true });
  const snap = (await db.collection('registrations').get()).docs[0];
  const out = await approve(snap.id, 'adm1');
  const uid = await uidOf(out.userId);
  assert.equal((await db.doc('studentPrivate/' + uid).get()).data().guardian.email, 'p@example.com');
});

test('submitRegistration: bad input, honeypot and flood throttle', async () => {
  await fails(ops.submitRegistration({ ...REG, email: 'nope' }), 'invalid-argument');
  await fails(ops.submitRegistration({ ...REG, privacyAccepted: false }), 'invalid-argument');
  await fails(ops.submitRegistration({ ...REG, firstName: ' ' }), 'invalid-argument');
  await fails(ops.submitRegistration({ ...REG, ageGroup: 'x' }), 'invalid-argument');
  assert.deepEqual(await ops.submitRegistration({ ...REG, website: 'http://spam' }), { ok: true });
  assert.equal((await db.collection('registrations').get()).size, 0, 'honeypot writes nothing');
  for (let i = 0; i < 40; i++) await db.collection('registrations').add({ status: 'pending', createdAt: admin.firestore.FieldValue.serverTimestamp() });
  await fails(ops.submitRegistration(REG), 'resource-exhausted');
});
