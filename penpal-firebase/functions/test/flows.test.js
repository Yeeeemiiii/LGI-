'use strict';
// Runs against the Firestore emulator:  cd penpal-firebase && npm run test:functions
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8081';
const PROJECT = 'demo-lgi-flows';
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const { Timestamp } = admin.firestore;

const accounts = require('../lib/accounts');
const matching = require('../lib/matching');
const letters = require('../lib/letters');

function fakeAuth() {
  const users = new Map(); let n = 0;
  return {
    users,
    async createUser({ email, displayName, password }) {
      for (const u of users.values()) if (u.email === email) { const e = new Error('dup'); e.code = 'auth/email-already-exists'; throw e; }
      const uid = `u${++n}_${Math.random().toString(36).slice(2, 8)}`;
      users.set(uid, { uid, email, displayName, password, claims: {} });
      return { uid };
    },
    async setCustomUserClaims(uid, claims) { users.get(uid).claims = claims; },
    async getUser(uid) { const u = users.get(uid); if (!u) throw new Error('nf'); return u; },
    async deleteUser(uid) { users.delete(uid); },
    async updateUser(uid, p) { Object.assign(users.get(uid), p); },
    async revokeRefreshTokens() {},
    async getUserByEmail(email) { for (const u of users.values()) if (u.email === email) return Object.assign({ customClaims: u.claims }, u); const e = new Error('nf'); e.code = 'auth/user-not-found'; throw e; },
    async generatePasswordResetLink(email) { return `https://example.test/reset?e=${email}`; },
  };
}

let clock, auth;
const ctx = () => ({ db, auth, now: () => new Date(clock), rand: () => 0.5 });
const words = (n) => Array(n).fill('hello').join(' ');
const caller = (uid, role, schoolId = '') => ({ uid, role, schoolId, emailVerified: true });
let seq = 0;
async function seedUser(over = {}) {
  const uid = over.uid || `seed${++seq}`;
  const extra = Object.assign({}, over); delete extra.uid;
  await db.doc(`users/${uid}`).set(Object.assign({
    role: 'member', displayName: 'Ola', schoolId: '', country: 'DE', ageGroup: 'adult', languagesLearning: ['en'], status: 'active',
    trusted: false, trustedRevoked: false, approvedLetterCount: 0, flaggedLetterCount: 0, recentSends: [], testAccount: false,
  }, extra));
  return uid;
}
async function seedSchool(id, approved = true) { await db.doc(`schools/${id}`).set({ name: id, approved, teacherUids: [] }); }
async function seedPairing(a, b, over = {}) {
  const ref = db.collection('pairings').doc();
  await ref.set(Object.assign({ memberUids: [a, b], language: 'en', type: 'member', ageGroup: 'adult', status: 'active', acceptedBy: [a, b], memberProfiles: {}, requestIds: {} }, over));
  return ref.id;
}
async function seedDraft(uid, pairId, body) {
  const ref = db.collection('drafts').doc();
  await ref.set({ ownerUid: uid, pairId, body, updatedAt: Timestamp.now() });
  return ref.id;
}

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  clock = Date.UTC(2026, 11, 14, 12, 0, 0);
  auth = fakeAuth();
});

const rejects = (p, code) => assert.rejects(p, (e) => e.code === code);

test('admin creates teacher, teacher creates student', async () => {
  await seedSchool('s1');
  const admin1 = caller('adm', 'admin');
  const t = await accounts.createTeacher(ctx(), admin1, { email: 'T@School.de', displayName: 'Frau Weber', schoolId: 's1', country: 'DE' });
  assert.ok(t.setupLink);
  assert.deepEqual(auth.users.get(t.uid).claims, { role: 'teacher', schoolId: 's1' });
  assert.ok((await db.doc('schools/s1').get()).data().teacherUids.includes(t.uid));
  await rejects(accounts.createTeacher(ctx(), caller('x', 'member'), { email: 'a@b.de', displayName: 'A', schoolId: 's1', country: 'DE' }), 'permission-denied');
  const s = await accounts.createStudent(ctx(), caller(t.uid, 'teacher', 's1'), { displayName: 'Zoë', country: 'DE', ageGroup: 'minor', languagesLearning: ['en'] });
  assert.match(s.username, /^zoe\.\d{4}$/);
  assert.ok(s.password.length >= 14);
  assert.deepEqual(auth.users.get(s.uid).claims, { role: 'student', schoolId: 's1' });
  await rejects(accounts.createStudent(ctx(), caller(t.uid, 'teacher', 's1'), { displayName: 'Bob99', country: 'DE', ageGroup: 'minor', languagesLearning: ['en'] }), 'invalid-argument');
});

test('unapproved school cannot get accounts', async () => {
  await seedSchool('s2', false);
  await rejects(accounts.createTeacher(ctx(), caller('adm', 'admin'), { email: 'a@b.de', displayName: 'A', schoolId: 's2', country: 'DE' }), 'failed-precondition');
});

test('member registration needs verified email, adult confirmation and clean profile', async () => {
  const uid = 'newbie';
  const base = { displayName: 'Ola', country: 'NG', languagesLearning: ['yo'], confirmAdult: true, intro: 'I love music', interests: ['music'] };
  await rejects(accounts.registerMember(ctx(), { uid, role: '', emailVerified: false }, base), 'failed-precondition');
  await rejects(accounts.registerMember(ctx(), caller(uid, ''), Object.assign({}, base, { confirmAdult: false })), 'invalid-argument');
  await rejects(accounts.registerMember(ctx(), caller(uid, ''), Object.assign({}, base, { intro: 'write me at ola@example.com' })), 'invalid-argument');
  auth.users.set(uid, { uid, claims: {} });
  await accounts.registerMember(ctx(), caller(uid, ''), base);
  assert.equal(auth.users.get(uid).claims.role, 'member');
  assert.equal((await db.doc(`users/${uid}`).get()).data().ageGroup, 'adult');
  assert.ok((await db.doc(`profiles/${uid}`).get()).exists);
});

test('matching pairs two adults, never adult with minor, never same-school students', async () => {
  const a = await seedUser(), b = await seedUser(), kid = await seedUser({ ageGroup: 'minor' });
  const r1 = await matching.requestPenpal(ctx(), caller(a, 'member'), { language: 'en' });
  assert.equal(r1.matched, false);
  await rejects(matching.requestPenpal(ctx(), caller(a, 'member'), { language: 'en' }), 'already-exists');
  const r2 = await matching.requestPenpal(ctx(), caller(b, 'member'), { language: 'en' });
  assert.equal(r2.matched, true);
  const p = (await db.doc(`pairings/${r2.pairId}`).get()).data();
  assert.equal(p.status, 'requested');
  assert.deepEqual([...p.memberUids].sort(), [a, b].sort());
  // a minor-flagged member (same role) never matches an adult
  const c = await seedUser();
  const r3 = await matching.requestPenpal(ctx(), caller(kid, 'member'), { language: 'fr' });
  const r4 = await matching.requestPenpal(ctx(), caller(c, 'member'), { language: 'fr' });
  assert.equal(r3.matched, false); assert.equal(r4.matched, false);
  // students from the same school are not paired; different schools are
  await seedSchool('A'); await seedSchool('B');
  const s1 = await seedUser({ role: 'student', schoolId: 'A', ageGroup: 'minor' });
  const s2 = await seedUser({ role: 'student', schoolId: 'A', ageGroup: 'minor' });
  const s3 = await seedUser({ role: 'student', schoolId: 'B', ageGroup: 'minor' });
  const t1 = await seedUser({ role: 'teacher', schoolId: 'A' });
  const t3 = await seedUser({ role: 'teacher', schoolId: 'B' });
  await rejects(matching.requestPenpal(ctx(), caller(s1, 'student', 'A'), { language: 'de' }), 'permission-denied'); // minor cannot ask alone
  await matching.requestPenpal(ctx(), caller(t1, 'teacher', 'A'), { language: 'de', forUid: s1 });
  const same = await matching.requestPenpal(ctx(), caller(t1, 'teacher', 'A'), { language: 'de', forUid: s2 });
  assert.equal(same.matched, false);
  const other = await matching.requestPenpal(ctx(), caller(t3, 'teacher', 'B'), { language: 'de', forUid: s3 });
  assert.equal(other.matched, true);
  await rejects(matching.requestPenpal(ctx(), caller(t3, 'teacher', 'B'), { language: 'de', forUid: s1 }), 'permission-denied');
});

test('both accept -> active with partner profiles copied; decline re-opens the other request', async () => {
  const a = await seedUser({ displayName: 'Anna' }), b = await seedUser({ displayName: 'Ben' });
  await db.doc(`profiles/${a}`).set({ intro: 'Hi, I am Anna', interests: ['art'] });
  await matching.requestPenpal(ctx(), caller(a, 'member'), { language: 'en' });
  const m = await matching.requestPenpal(ctx(), caller(b, 'member'), { language: 'en' });
  let r = await matching.respondToPairing(ctx(), caller(a, 'member'), { pairId: m.pairId, accept: true });
  assert.equal(r.status, 'requested');
  await rejects(matching.respondToPairing(ctx(), caller(a, 'member'), { pairId: m.pairId, accept: true }), 'already-exists');
  r = await matching.respondToPairing(ctx(), caller(b, 'member'), { pairId: m.pairId, accept: true });
  assert.equal(r.status, 'active');
  const p = (await db.doc(`pairings/${m.pairId}`).get()).data();
  assert.equal(p.memberProfiles[a].displayName, 'Anna');
  assert.equal(p.memberProfiles[a].intro, 'Hi, I am Anna');
  // decline path
  const c = await seedUser(), d = await seedUser();
  await matching.requestPenpal(ctx(), caller(c, 'member'), { language: 'fr' });
  const m2 = await matching.requestPenpal(ctx(), caller(d, 'member'), { language: 'fr' });
  await matching.respondToPairing(ctx(), caller(c, 'member'), { pairId: m2.pairId, accept: false });
  assert.equal((await db.doc(`pairings/${m2.pairId}`).get()).data().status, 'ended');
  const reqD = await db.doc(`penpalRequests/${m2.requestId}`).get();
  assert.equal(reqD.data().status, 'open'); // d is re-opened (c declined)
});

test('a minor student cannot answer for themselves; their teacher can', async () => {
  await seedSchool('A'); await seedSchool('B');
  const s1 = await seedUser({ role: 'student', schoolId: 'A', ageGroup: 'minor' });
  const s2 = await seedUser({ role: 'student', schoolId: 'B', ageGroup: 'minor' });
  const t1 = await seedUser({ role: 'teacher', schoolId: 'A' });
  const t2 = await seedUser({ role: 'teacher', schoolId: 'B' });
  await matching.requestPenpal(ctx(), caller(t1, 'teacher', 'A'), { language: 'en', forUid: s1 });
  const m = await matching.requestPenpal(ctx(), caller(t2, 'teacher', 'B'), { language: 'en', forUid: s2 });
  await rejects(matching.respondToPairing(ctx(), caller(s1, 'student', 'A'), { pairId: m.pairId, accept: true }), 'permission-denied');
  await rejects(matching.respondToPairing(ctx(), caller(t2, 'teacher', 'B'), { pairId: m.pairId, accept: true, forUid: s1 }), 'permission-denied');
  await matching.respondToPairing(ctx(), caller(t1, 'teacher', 'A'), { pairId: m.pairId, accept: true, forUid: s1 });
  const r = await matching.respondToPairing(ctx(), caller(t2, 'teacher', 'B'), { pairId: m.pairId, accept: true, forUid: s2 });
  assert.equal(r.status, 'active');
});

test('submitDraft: length, contact details, routing, daily limit', async () => {
  const a = await seedUser(), b = await seedUser();
  const pair = await seedPairing(a, b);
  let d = await seedDraft(a, pair, 'too short');
  await rejects(letters.submitDraft(ctx(), caller(a, 'member'), { draftId: d }), 'invalid-argument');
  assert.ok((await db.doc(`drafts/${d}`).get()).exists); // draft kept
  await db.doc(`drafts/${d}`).update({ body: words(40) + ' mail me at ola@example.com' });
  await rejects(letters.submitDraft(ctx(), caller(a, 'member'), { draftId: d }), 'invalid-argument');
  assert.equal((await db.collection('letters').get()).size, 0);
  await rejects(letters.submitDraft(ctx(), caller(b, 'member'), { draftId: d }), 'not-found'); // not the owner
  await db.doc(`drafts/${d}`).update({ body: words(40) });
  const r = await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: d });
  assert.equal(r.status, 'lgi_review');
  assert.equal((await db.doc(`drafts/${d}`).get()).exists, false);
  const l = (await db.doc(`letters/${r.letterId}`).get()).data();
  assert.equal(l.toUid, b); assert.equal(l.fromSchoolId, '');
  for (let i = 0; i < 2; i++) await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) });
  await rejects(letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) }), 'resource-exhausted');
  clock += 25 * 3600 * 1000;
  const again = await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) });
  assert.ok(again.letterId);
});

test('student letters go to the teacher; only their own school teacher reviews; then LGI review; reviewer needs two', async () => {
  await seedSchool('A'); await seedSchool('B');
  const s1 = await seedUser({ role: 'student', schoolId: 'A', ageGroup: 'minor' });
  const s2 = await seedUser({ role: 'student', schoolId: 'B', ageGroup: 'minor' });
  const tA = await seedUser({ role: 'teacher', schoolId: 'A' });
  const tB = await seedUser({ role: 'teacher', schoolId: 'B' });
  const pair = await seedPairing(s1, s2, { type: 'student', ageGroup: 'minor' });
  const r = await letters.submitDraft(ctx(), caller(s1, 'student', 'A'), { draftId: await seedDraft(s1, pair, words(40)) });
  assert.equal(r.status, 'teacher_review');
  assert.equal((await db.doc(`letters/${r.letterId}`).get()).data().fromSchoolId, 'A');
  await rejects(letters.teacherReview(ctx(), caller(tB, 'teacher', 'B'), { letterId: r.letterId, decision: 'approve' }), 'permission-denied');
  await rejects(letters.teacherReview(ctx(), caller(tA, 'teacher', 'A'), { letterId: r.letterId, decision: 'reject' }), 'invalid-argument'); // reason needed
  await letters.teacherReview(ctx(), caller(tA, 'teacher', 'A'), { letterId: r.letterId, decision: 'approve' });
  const rev1 = caller('rev1', 'reviewer'), rev2 = caller('rev2', 'reviewer');
  let x = await letters.lgiReview(ctx(), rev1, { letterId: r.letterId, decision: 'approve' });
  assert.equal(x.status, 'lgi_review');
  await rejects(letters.lgiReview(ctx(), rev1, { letterId: r.letterId, decision: 'approve' }), 'failed-precondition');
  x = await letters.lgiReview(ctx(), rev2, { letterId: r.letterId, decision: 'approve' });
  assert.equal(x.status, 'in_transit');
  const l = (await db.doc(`letters/${r.letterId}`).get()).data();
  const hours = (l.deliverAt.toMillis() - clock) / 3600000;
  assert.ok(hours >= 24 && hours <= 72, `delay ${hours}h`);
  assert.equal((await db.doc(`users/${s1}`).get()).data().approvedLetterCount, 1);
});

test('admin approval is final; any rejection is final and needs a reason; reviewers cannot review their own letters', async () => {
  const a = await seedUser(), b = await seedUser();
  const pair = await seedPairing(a, b);
  const l1 = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  const l2 = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  await rejects(letters.lgiReview(ctx(), caller(a, 'reviewer'), { letterId: l1, decision: 'approve' }), 'permission-denied');
  await rejects(letters.lgiReview(ctx(), caller('rev', 'reviewer'), { letterId: l1, decision: 'reject' }), 'invalid-argument');
  await rejects(letters.lgiReview(ctx(), caller('mem', 'member'), { letterId: l1, decision: 'approve' }), 'permission-denied');
  assert.equal((await letters.lgiReview(ctx(), caller('adm', 'admin'), { letterId: l1, decision: 'approve' })).status, 'in_transit');
  assert.equal((await letters.lgiReview(ctx(), caller('rev', 'reviewer'), { letterId: l2, decision: 'reject', reason: 'unsafe content' })).status, 'rejected');
  assert.equal((await db.doc(`letters/${l2}`).get()).data().rejectionReason, 'unsafe content');
});

test('delivery job delivers only letters whose time has come; test mode is immediate', async () => {
  const a = await seedUser(), b = await seedUser();
  const pair = await seedPairing(a, b);
  const l = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  await letters.lgiReview(ctx(), caller('adm', 'admin'), { letterId: l, decision: 'approve' });
  assert.equal((await letters.deliverDue(ctx())).delivered, 0);
  clock += 73 * 3600 * 1000;
  assert.equal((await letters.deliverDue(ctx())).delivered, 1);
  assert.equal((await db.doc(`letters/${l}`).get()).data().status, 'delivered');
  // test mode
  await db.doc('settings/platform').set({ testMode: true });
  const l2 = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  await letters.lgiReview(ctx(), caller('adm', 'admin'), { letterId: l2, decision: 'approve' });
  assert.equal((await db.doc(`letters/${l2}`).get()).data().status, 'delivered'); // delivered at approval, no job needed
  assert.equal((await letters.deliverDue(ctx())).delivered, 0);
  // pause
  await db.doc('settings/platform').set({ paused: true });
  await rejects(letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) }), 'failed-precondition');
});

test('trusted members: 10 clean approvals earn trust, 1 in 5 read; a report revokes it; minors never sampled', async () => {
  const a = await seedUser({ approvedLetterCount: 9 }), b = await seedUser();
  const pair = await seedPairing(a, b);
  const l = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  await letters.lgiReview(ctx(), caller('adm', 'admin'), { letterId: l, decision: 'approve' });
  assert.equal((await db.doc(`users/${a}`).get()).data().trusted, true);
  clock += 25 * 3600 * 1000;
  // rand()=0.5 -> floor(0.5*5)=2 != 0 -> sampled out (goes straight to transit)
  const r = await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) });
  assert.equal(r.status, 'in_transit');
  await letters.reportLetter(ctx(), caller(b, 'member'), { letterId: r.letterId, reason: 'this felt wrong' });
  const u = (await db.doc(`users/${a}`).get()).data();
  assert.equal(u.trusted, false); assert.equal(u.trustedRevoked, true);
  assert.equal((await db.collection('reports').get()).size, 1);
  // a trusted adult writing in a minor pairing is always fully reviewed
  const kid = await seedUser({ ageGroup: 'minor' });
  const trusted = await seedUser({ trusted: true });
  const p2 = await seedPairing(trusted, kid, { ageGroup: 'minor' });
  const r2 = await letters.submitDraft(ctx(), caller(trusted, 'member'), { draftId: await seedDraft(trusted, p2, words(40)) });
  assert.equal(r2.status, 'lgi_review');
});

test('admin resolves a report once; others cannot', async () => {
  await db.doc('reports/rp1').set({ reporterUid: 'x', letterId: 'l', reason: 'bad', status: 'open' });
  await rejects(letters.resolveReport(ctx(), caller('u', 'member'), { reportId: 'rp1' }), 'permission-denied');
  const r = await letters.resolveReport(ctx(), caller('adm', 'admin'), { reportId: 'rp1', note: 'checked, fine' });
  assert.equal(r.status, 'resolved');
  const d = (await db.doc('reports/rp1').get()).data();
  assert.equal(d.status, 'resolved'); assert.equal(d.resolutionNote, 'checked, fine');
  await rejects(letters.resolveReport(ctx(), caller('adm', 'admin'), { reportId: 'rp1' }), 'failed-precondition');
  await rejects(letters.resolveReport(ctx(), caller('adm', 'admin'), { reportId: 'nope' }), 'not-found');
});

test('ending a pairing stops letters still in the pipeline', async () => {
  const a = await seedUser(), b = await seedUser();
  const pair = await seedPairing(a, b);
  const l = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  await matching.endPairing(ctx(), caller(b, 'member'), { pairId: pair, block: true });
  const letter = (await db.doc(`letters/${l}`).get()).data();
  assert.equal(letter.status, 'rejected'); assert.equal(letter.rejectionReason, 'pairing_ended');
  await rejects(matching.endPairing(ctx(), caller('stranger', 'member'), { pairId: pair }), 'permission-denied');
});

test('only admins give staff roles, and not to themselves', async () => {
  auth.users.set('r1', { uid: 'r1', displayName: 'Head of languages', claims: {} });
  await rejects(accounts.setStaffRole(ctx(), caller('x', 'reviewer'), { uid: 'r1', role: 'reviewer' }), 'permission-denied');
  await rejects(accounts.setStaffRole(ctx(), caller('adm', 'admin'), { uid: 'adm', role: 'admin' }), 'failed-precondition');
  await accounts.setStaffRole(ctx(), caller('adm', 'admin'), { uid: 'r1', role: 'reviewer' });
  assert.equal(auth.users.get('r1').claims.role, 'reviewer');
});

test('setup link is e-mailed (not returned); falls back to the link if mail fails; admin can resend', async () => {
  await seedSchool('s1');
  const adm = caller('adm', 'admin');
  const sent = [];
  const mailCtx = () => Object.assign(ctx(), { sendMail: async (m) => { sent.push(m); } });
  const t = await accounts.createTeacher(mailCtx(), adm, { email: 'weber@school.de', displayName: 'Frau Weber', schoolId: 's1', country: 'DE' });
  assert.equal(t.emailed, true); assert.equal(t.setupLink, null);
  assert.equal(sent.length, 1); assert.equal(sent[0].to, 'weber@school.de');
  assert.match(sent[0].text, /Frau Weber/); assert.match(sent[0].text, /https:\/\/example\.test\/reset/);
  const failing = () => Object.assign(ctx(), { sendMail: async () => { throw new Error('smtp down'); } });
  const r = await accounts.createReviewer(failing(), adm, { email: 'rev2@lgi.example', displayName: 'Rev Two' });
  assert.equal(r.emailed, false); assert.ok(r.setupLink); // fallback for the admin
  const again = await accounts.resendSetupLink(mailCtx(), adm, { email: 'weber@school.de' });
  assert.equal(again.emailed, true); assert.equal(sent.length, 2);
  await rejects(accounts.resendSetupLink(mailCtx(), caller('x', 'member'), { email: 'weber@school.de' }), 'permission-denied');
  await rejects(accounts.resendSetupLink(mailCtx(), adm, { email: 'nobody@x.de' }), 'not-found');
});

test('admin creates a reviewer; reviewer can review, others cannot create reviewers', async () => {
  const adm = caller('adm', 'admin');
  const r = await accounts.createReviewer(ctx(), adm, { email: 'Rev@LGI.example', displayName: 'Head Languages' });
  assert.ok(r.setupLink);
  assert.deepEqual(auth.users.get(r.uid).claims, { role: 'reviewer' });
  const u = (await db.doc(`users/${r.uid}`).get()).data();
  assert.equal(u.role, 'reviewer'); assert.equal(u.schoolId, '');
  await rejects(accounts.createReviewer(ctx(), adm, { email: 'rev@lgi.example', displayName: 'Again' }), 'already-exists');
  await rejects(accounts.createReviewer(ctx(), caller('t', 'teacher', 's1'), { email: 'x@y.de', displayName: 'X' }), 'permission-denied');
  await rejects(accounts.createReviewer(ctx(), adm, { email: 'not-an-email', displayName: 'X' }), 'invalid-argument');
  // the new reviewer can review a letter in lgi_review (needs a second approver)
  const a = await seedUser(), b = await seedUser();
  const pair = await seedPairing(a, b);
  const l = (await letters.submitDraft(ctx(), caller(a, 'member'), { draftId: await seedDraft(a, pair, words(40)) })).letterId;
  const x = await letters.lgiReview(ctx(), caller(r.uid, 'reviewer'), { letterId: l, decision: 'approve' });
  assert.equal(x.status, 'lgi_review');
});
