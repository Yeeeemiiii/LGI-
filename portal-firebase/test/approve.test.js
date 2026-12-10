// Tests approveRegistration against the Auth + Firestore emulators (run via: npm test).
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { makeApprove, requireAdmin, normalise } = require('../functions/approve');

const PROJECT = 'demo-lgi-portal';
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const auth = admin.auth();
const approve = makeApprove(admin);

const wipe = async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
};
const reg = (id, extra = {}) => db.doc('registrations/' + id).set({ firstName: 'Ola', lastName: 'Ade', ageGroup: 'adult', status: 'pending', ...extra });
const fails = async (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });

before(() => { assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST, 'run through npm test (emulators)'); });
beforeEach(wipe);
after(() => admin.app().delete());

test('normalise matches the website (accents, spaces, case)', () => {
  assert.equal(normalise('Ọlá'), 'ola');
  assert.equal(normalise(' José Müller '), 'josemuller');
});

test('adult: creates login with student role, profile, number 1, registration approved; password not stored', async () => {
  await reg('r1', { firstName: 'Ọlá', lastName: 'Adé' });
  const out = await approve('r1', 'adm1');
  assert.equal(out.userId, 'ola.ade.1');
  assert.equal(out.studentNumber, 1);
  assert.ok(out.password && out.password.length >= 14);

  const user = await auth.getUserByEmail('ola.ade.1@portal.lgimpact.org');
  assert.equal(user.customClaims.role, 'student');
  const s = (await db.doc('students/' + user.uid).get()).data();
  assert.equal(s.studentNumber, 1); assert.equal(s.ageGroup, 'adult'); assert.deepEqual(s.tutorUids, []);
  assert.equal((await db.doc('counters/students').get()).data().last, 1);
  const r = (await db.doc('registrations/r1').get()).data();
  assert.equal(r.status, 'approved'); assert.equal(r.studentUid, user.uid); assert.equal(r.approvedBy, 'adm1');
  assert.ok(!JSON.stringify(r).includes(out.password), 'password must not be stored');
  assert.ok(!(await db.doc('studentPrivate/' + user.uid).get()).exists);
});

test('numbers come from one global sequence and are never reused', async () => {
  await reg('a'); await reg('b', { firstName: 'Jo', lastName: 'Mueller' });
  assert.equal((await approve('a', 'adm1')).studentNumber, 1);
  assert.equal((await approve('b', 'adm1')).studentNumber, 2);
});

test('two approvals at the same moment get different numbers', async () => {
  await reg('a'); await reg('b', { firstName: 'Jo', lastName: 'Mueller' });
  const [x, y] = await Promise.all([approve('a', 'adm1'), approve('b', 'adm1')]);
  assert.deepEqual([x.studentNumber, y.studentNumber].sort(), [1, 2]);
});

test('minor needs a guardian; without one nothing is created and no number is used', async () => {
  await reg('m', { ageGroup: 'minor' });
  await fails(approve('m', 'adm1'), 'invalid-argument');
  assert.ok(!(await db.doc('counters/students').get()).exists);
  assert.equal((await db.doc('registrations/m').get()).data().status, 'pending');
});

test('minor with guardian: guardian saved in studentPrivate', async () => {
  await reg('m', { ageGroup: 'minor', guardian: { name: 'Parent', email: 'p@example.com' } });
  const out = await approve('m', 'adm1');
  const user = await auth.getUserByEmail(out.userId + '@portal.lgimpact.org');
  assert.equal((await db.doc('studentPrivate/' + user.uid).get()).data().guardian.name, 'Parent');
});

test('with a class: member, enrollment and tutorUids are set up', async () => {
  await db.doc('classes/c1').set({ language: 'German', level: 'A1', tutorUid: 'tutA' });
  await reg('r', { classId: 'c1' });
  const out = await approve('r', 'adm1');
  const user = await auth.getUserByEmail(out.userId + '@portal.lgimpact.org');
  assert.deepEqual((await db.doc('students/' + user.uid).get()).data().tutorUids, ['tutA']);
  assert.equal((await db.doc('classes/c1/members/' + user.uid).get()).data().active, true);
  const enr = await db.collection('students/' + user.uid + '/enrollments').get();
  assert.equal(enr.size, 1);
  const e = enr.docs[0].data();
  assert.equal(e.level, 'A1'); assert.equal(e.tutorUid, 'tutA'); assert.equal(e.status, 'active'); assert.equal(e.classId, 'c1');
});

test('unknown class is refused before anything is created', async () => {
  await reg('r', { classId: 'nope' });
  await fails(approve('r', 'adm1'), 'invalid-argument');
  assert.ok(!(await db.doc('counters/students').get()).exists);
});

test('cannot approve twice, or a missing registration', async () => {
  await reg('r');
  await approve('r', 'adm1');
  await fails(approve('r', 'adm1'), 'failed-precondition');
  await fails(approve('nope', 'adm1'), 'not-found');
});

test('retry after a failed attempt reuses the number and the leftover login', async () => {
  await auth.createUser({ email: 'ola.ade.5@portal.lgimpact.org', password: 'whatever123' });
  await reg('r', { status: 'failed', studentNumber: 5 });
  const out = await approve('r', 'adm1');
  assert.equal(out.studentNumber, 5);
  assert.equal(out.userId, 'ola.ade.5');
  assert.ok(!(await db.doc('counters/students').get()).exists, 'counter untouched on retry');
  assert.equal((await db.doc('registrations/r').get()).data().status, 'approved');
});

test('only admins may call: signed-out, student and tutor are refused', () => {
  assert.throws(() => requireAdmin({}), (e) => e.code === 'unauthenticated');
  for (const role of ['student', 'tutor', undefined]) {
    assert.throws(() => requireAdmin({ auth: { uid: 'x', token: { role } } }), (e) => e.code === 'permission-denied');
  }
  assert.equal(requireAdmin({ auth: { uid: 'adm1', token: { role: 'admin' } } }), 'adm1');
});
