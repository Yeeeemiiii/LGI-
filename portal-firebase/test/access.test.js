// Tests for functions/access.js (set-password links and their e-mails) on the emulators, with a fake mail sender.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const { makeApprove } = require('../functions/approve');
const { makeAccess } = require('../functions/access');

const PROJECT = 'demo-lgi-portal';
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const auth = admin.auth();
const approve = makeApprove(admin);
const D = '@portal.lgimpact.org';

let mails = []; let failMail = false; let clock = Date.now();
const sendMail = async (m) => { if (failMail) throw new Error('smtp down'); mails.push(m); };
const access = makeAccess(admin, { sendMail, now: () => clock });
const tokenOf = (link) => link.split('#')[1];
const fails = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });

const wipe = async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
};
async function register(data) {
  const reg = await db.collection('registrations').add({ firstName: 'Ada', lastName: 'Obi', ageGroup: 'adult', status: 'pending', ...data });
  const approved = await approve(reg.id, 'adm');
  return { regId: reg.id, approved };
}

before(() => { assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST, 'run through npm test (emulators)'); });
beforeEach(async () => { await wipe(); mails = []; failMail = false; clock = Date.now(); });
after(() => admin.app().delete());

test('adult approval: link is e-mailed, no password in the mail, link is not shown to the admin', async () => {
  const { regId, approved } = await register({ contactEmail: 'Ada@Example.com' });
  const out = await access.afterApproval(regId, approved);
  assert.deepEqual(out.emailedTo, ['ada@example.com']);
  assert.equal(out.setupLink, null);
  assert.equal(out.mailProblem, null);
  assert.equal(mails.length, 1);
  assert.ok(mails[0].text.includes(approved.userId));
  assert.ok(mails[0].text.includes('https://lgimpact.org/set-password#'));
  assert.ok(!mails[0].text.includes(approved.password), 'the password must never be in the mail');
  assert.ok(!('password' in out));
  assert.ok(!mails[0].text.includes('Obi'), 'surname stays out of the mail');
});

test('minor approval: mail goes to the student contact and to the guardian, once each', async () => {
  const { regId, approved } = await register({ ageGroup: 'minor', contactEmail: 'kid@example.com', guardian: { name: 'Parent', email: 'parent@example.com' } });
  const out = await access.afterApproval(regId, approved);
  assert.deepEqual(out.emailedTo.sort(), ['kid@example.com', 'parent@example.com']);
  assert.ok(out.minor);
  const same = await register({ firstName: 'Bo', lastName: 'Ng', ageGroup: 'minor', contactEmail: 'same@example.com', guardian: { name: 'P', email: 'SAME@example.com' } });
  mails = [];
  const o2 = await access.afterApproval(same.regId, same.approved);
  assert.deepEqual(o2.emailedTo, ['same@example.com']);
});

test('mail failure or missing address: the admin gets the link instead, account still exists', async () => {
  failMail = true;
  const a = await register({ contactEmail: 'ada@example.com' });
  const o1 = await access.afterApproval(a.regId, a.approved);
  assert.deepEqual(o1.emailedTo, []);
  assert.ok(o1.setupLink.startsWith('https://lgimpact.org/set-password#'));
  assert.ok(o1.mailProblem);
  failMail = false;
  const b = await register({ firstName: 'Cy', lastName: 'Ade' });
  const o2 = await access.afterApproval(b.regId, b.approved);
  assert.ok(o2.setupLink);
  assert.match(o2.mailProblem, /No e-mail address/);
  assert.ok(await auth.getUserByEmail(a.approved.userId + D));
});

test('completePasswordSetup: sets the password once, link then dead; token is stored hashed', async () => {
  const { regId, approved } = await register({ contactEmail: 'ada@example.com' });
  await access.afterApproval(regId, approved);
  const token = tokenOf(mails[0].text.match(/https:\/\/\S+/)[0]);
  const stored = (await db.collection('passwordSetups').get()).docs;
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].id, token);
  assert.ok(!JSON.stringify(stored[0].data()).includes(token));
  const r = await access.completePasswordSetup({ token, password: 'a-long-enough-pass' });
  assert.equal(r.userId, approved.userId);
  // sign in with the new password through the Auth emulator
  const res = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: approved.userId + D, password: 'a-long-enough-pass', returnSecureToken: true }),
  });
  assert.equal(res.status, 200);
  await fails(access.completePasswordSetup({ token, password: 'another-long-pass' }), 'failed-precondition');
});

test('completePasswordSetup: bad token, short password, expired link are refused', async () => {
  const { regId, approved } = await register({ contactEmail: 'ada@example.com' });
  await access.afterApproval(regId, approved);
  const token = tokenOf(mails[0].text.match(/https:\/\/\S+/)[0]);
  await fails(access.completePasswordSetup({ token: 'x'.repeat(43), password: 'a-long-enough-pass' }), 'not-found');
  await fails(access.completePasswordSetup({ token: 'short', password: 'a-long-enough-pass' }), 'invalid-argument');
  await fails(access.completePasswordSetup({ token, password: 'short' }), 'invalid-argument');
  clock += 8 * 24 * 3600 * 1000;
  await fails(access.completePasswordSetup({ token, password: 'a-long-enough-pass' }), 'deadline-exceeded');
});

test('a disabled account cannot use a link, and the link stays unused', async () => {
  const { regId, approved } = await register({ contactEmail: 'ada@example.com' });
  await access.afterApproval(regId, approved);
  const token = tokenOf(mails[0].text.match(/https:\/\/\S+/)[0]);
  const u = await auth.getUserByEmail(approved.userId + D);
  await auth.updateUser(u.uid, { disabled: true });
  await fails(access.completePasswordSetup({ token, password: 'a-long-enough-pass' }), 'failed-precondition');
  const d = (await db.collection('passwordSetups').get()).docs[0].data();
  assert.equal(d.used, false);
});

test('sendSetupLink: new link replaces the old one; stored contact or typed address; admins refused', async () => {
  const { regId, approved } = await register({ contactEmail: 'ada@example.com' });
  await access.afterApproval(regId, approved);
  const oldToken = tokenOf(mails[0].text.match(/https:\/\/\S+/)[0]);
  mails = [];
  const o = await access.sendSetupLink({ userId: approved.userId });
  assert.deepEqual(o.emailedTo, ['ada@example.com']);
  const newToken = tokenOf(mails[0].text.match(/https:\/\/\S+/)[0]);
  assert.notEqual(oldToken, newToken);
  await fails(access.completePasswordSetup({ token: oldToken, password: 'a-long-enough-pass' }), 'failed-precondition');
  mails = [];
  const typed = await access.sendSetupLink({ userId: approved.userId, email: 'other@example.com' });
  assert.deepEqual(typed.emailedTo, ['other@example.com']);
  await fails(access.sendSetupLink({ userId: approved.userId, email: 'not-an-email' }), 'invalid-argument');
  await fails(access.sendSetupLink({ userId: 'nobody.here' }), 'not-found');
  const adm = await auth.createUser({ email: 'boss' + D, password: 'x'.repeat(12) });
  await auth.setCustomUserClaims(adm.uid, { role: 'admin' });
  await fails(access.sendSetupLink({ userId: 'boss' }), 'permission-denied');
});

// ---------- tutors ----------
const { makeOps } = require('../functions/ops');
const opsT = makeOps(admin);

test('new tutor: link goes to the saved address with tutor wording, no password anywhere', async () => {
  await opsT.createTutor({ userId: 'tut.mail', name: 'Ada Tutor', email: 'Ada.T@example.com' }, 'adm');
  const out = await access.sendSetupLink({ userId: 'tut.mail' });
  assert.deepEqual(out.emailedTo, ['ada.t@example.com']);
  assert.equal(out.setupLink, null);
  assert.equal(mails.length, 1);
  assert.ok(mails[0].subject.includes('tutor account'));
  assert.ok(mails[0].text.includes('Hello Ada,'));
  assert.ok(mails[0].text.includes('tut.mail'));
  assert.ok(mails[0].text.includes('https://lgimpact.org/set-password#'));
  assert.ok(!('password' in out));
  // the tutor can then choose a password with the link
  const done = await access.completePasswordSetup({ token: tokenOf(mails[0].text.match(/https:\S+/)[0]), password: 'a-long-password-1' });
  assert.equal(done.userId, 'tut.mail');
});

test('new tutor without an e-mail address: the admin gets the link to pass on', async () => {
  await opsT.createTutor({ userId: 'tut.nomail', name: 'Bo Tutor' }, 'adm');
  const out = await access.sendSetupLink({ userId: 'tut.nomail' });
  assert.deepEqual(out.emailedTo, []);
  assert.ok(out.setupLink.startsWith('https://lgimpact.org/set-password#'));
  assert.ok(out.mailProblem);
  assert.equal(mails.length, 0);
});

test('new tutor, mail server down: the admin gets the link, the account stays', async () => {
  await opsT.createTutor({ userId: 'tut.down', name: 'Cy Tutor', email: 'cy@example.com' }, 'adm');
  failMail = true;
  const out = await access.sendSetupLink({ userId: 'tut.down' });
  assert.ok(out.setupLink);
  assert.ok(out.mailProblem);
  assert.ok((await auth.getUserByEmail('tut.down' + D)).uid);
});
