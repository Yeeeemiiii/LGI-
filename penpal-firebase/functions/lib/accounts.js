'use strict';
const crypto = require('crypto');
const { AppError } = require('./errors');
const { requireRole, str, id, displayName, getSettings, audit, FieldValue } = require('./common');
const { scan, blocking, reviewable } = require('./filter');
const { LANGS } = require('./text');
const { setupMail } = require('./mail');

const ALPHABET = 'abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomPassword(len = 14) {
  let s = '';
  for (const b of crypto.randomBytes(len)) s += ALPHABET[b % ALPHABET.length];
  return s;
}
const slug = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 12) || 'student';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function langs(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 5 || v.some(l => !LANGS.includes(l))) {
    throw new AppError('invalid-argument', 'Choose one to five languages from: ' + LANGS.join(', ') + '.');
  }
  return Array.from(new Set(v));
}
const ageGroup = (v) => {
  if (v !== 'minor' && v !== 'adult') throw new AppError('invalid-argument', 'Age group must be minor or adult.');
  return v;
};
const country = (v) => str(v, 'Country', { min: 2, max: 60 });

async function approvedSchool(db, schoolId) {
  const snap = await db.doc(`schools/${schoolId}`).get();
  if (!snap.exists) throw new AppError('not-found', 'School not found.');
  if (snap.data().approved !== true) throw new AppError('failed-precondition', 'This school is not approved yet.');
  return snap.data();
}

// Creates a one-time password link and e-mails it to the new person. If no mailer is configured or sending fails,
// the link is returned to the admin as a fallback (the admin then sends it). When the mail went out, the link is NOT returned.
async function sendSetup(ctx, { email, name, role, schoolName }) {
  let link;
  try {
    const site = process.env.PENPAL_SITE_URL || 'https://lgimpact.org';
    link = await ctx.auth.generatePasswordResetLink(email, { url: `${site}/penpals/login` });
  } catch (e) {
    return { emailed: false, setupLink: null };
  }
  if (typeof ctx.sendMail === 'function') {
    try {
      await ctx.sendMail(Object.assign({ to: email }, setupMail({ name, role, schoolName, link })));
      return { emailed: true, setupLink: null };
    } catch (e) {
      console.error('setup mail failed:', e && e.message);
    }
  }
  return { emailed: false, setupLink: link };
}

// Admin asks for a fresh setup link for a teacher or reviewer (the first one expires after about an hour).
async function resendSetupLink(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const email = str(data && data.email, 'Email', { max: 200 }).toLowerCase();
  let user;
  try { user = await ctx.auth.getUserByEmail(email); } catch (e) { throw new AppError('not-found', 'No account with this email.'); }
  const role = user.customClaims && user.customClaims.role;
  if (role !== 'teacher' && role !== 'reviewer') throw new AppError('failed-precondition', 'Only teacher and reviewer accounts can get a setup link.');
  const profile = await ctx.db.doc(`users/${user.uid}`).get();
  const p = profile.exists ? profile.data() : {};
  let schoolName = '';
  if (p.schoolId) { const sc = await ctx.db.doc(`schools/${p.schoolId}`).get(); schoolName = sc.exists ? sc.data().name : ''; }
  const r = await sendSetup(ctx, { email, name: user.displayName || p.displayName || '', role, schoolName });
  await audit(null, ctx.db, { actor: caller.uid, action: 'resendSetupLink', target: user.uid, meta: { emailed: r.emailed } });
  return { uid: user.uid, emailed: r.emailed, setupLink: r.setupLink };
}

function baseUser(extra) {
  return Object.assign({
    status: 'active', trusted: false, trustedRevoked: false, approvedLetterCount: 0, flaggedLetterCount: 0,
    recentSends: [], testAccount: false, createdAt: FieldValue.serverTimestamp(),
  }, extra);
}

// Admin creates a head teacher account for an approved school. Returns a link the admin sends to the teacher
// (the random starting password is never shown to anyone).
async function createTeacher(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const email = str(data && data.email, 'Email', { max: 200 }).toLowerCase();
  if (!EMAIL.test(email)) throw new AppError('invalid-argument', 'Email is not valid.');
  const name = displayName(data.displayName);
  const schoolId = id(data.schoolId, 'School');
  const school = await approvedSchool(ctx.db, schoolId);
  let user;
  try {
    user = await ctx.auth.createUser({ email, displayName: name, password: randomPassword(), emailVerified: false });
  } catch (e) {
    if (e && e.code === 'auth/email-already-exists') throw new AppError('already-exists', 'An account with this email already exists.');
    throw e;
  }
  try {
    await ctx.auth.setCustomUserClaims(user.uid, { role: 'teacher', schoolId });
    const batch = ctx.db.batch();
    batch.set(ctx.db.doc(`users/${user.uid}`), baseUser({ role: 'teacher', displayName: name, schoolId, country: country(data.country), ageGroup: 'adult', languagesLearning: [] }));
    batch.update(ctx.db.doc(`schools/${schoolId}`), { teacherUids: FieldValue.arrayUnion(user.uid) });
    audit(batch, ctx.db, { actor: caller.uid, action: 'createTeacher', target: user.uid, meta: { schoolId } });
    await batch.commit();
  } catch (e) {
    await ctx.auth.deleteUser(user.uid).catch(() => {});
    throw e;
  }
  const sent = await sendSetup(ctx, { email, name, role: 'teacher', schoolName: school.name });
  return { uid: user.uid, emailed: sent.emailed, setupLink: sent.setupLink };
}

// Admin creates a reviewer account (LGI staff who read letters in LGI review). Same setup-link flow as teachers.
async function createReviewer(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const email = str(data && data.email, 'Email', { max: 200 }).toLowerCase();
  if (!EMAIL.test(email)) throw new AppError('invalid-argument', 'Email is not valid.');
  const name = displayName(data.displayName);
  let user;
  try {
    user = await ctx.auth.createUser({ email, displayName: name, password: randomPassword(), emailVerified: false });
  } catch (e) {
    if (e && e.code === 'auth/email-already-exists') throw new AppError('already-exists', 'An account with this email already exists.');
    throw e;
  }
  try {
    await ctx.auth.setCustomUserClaims(user.uid, { role: 'reviewer' });
    const batch = ctx.db.batch();
    batch.set(ctx.db.doc(`users/${user.uid}`), baseUser({ role: 'reviewer', displayName: name, schoolId: '', country: '', ageGroup: 'adult', languagesLearning: [] }));
    audit(batch, ctx.db, { actor: caller.uid, action: 'createReviewer', target: user.uid, meta: {} });
    await batch.commit();
  } catch (e) {
    await ctx.auth.deleteUser(user.uid).catch(() => {});
    throw e;
  }
  const sent = await sendSetup(ctx, { email, name, role: 'reviewer', schoolName: '' });
  return { uid: user.uid, emailed: sent.emailed, setupLink: sent.setupLink };
}

// A head teacher (own school) or an admin creates a student account. The first password is returned ONCE.
async function createStudent(ctx, caller, data) {
  requireRole(caller, ['teacher', 'admin']);
  const schoolId = caller.role === 'teacher' ? caller.schoolId : id(data && data.schoolId, 'School');
  if (!schoolId) throw new AppError('permission-denied', 'Your account is not linked to a school.');
  await approvedSchool(ctx.db, schoolId);
  const name = displayName(data && data.displayName);
  const doc = baseUser({
    role: 'student', displayName: name, schoolId, country: country(data.country), ageGroup: ageGroup(data.ageGroup),
    languagesLearning: langs(data.languagesLearning), level: typeof data.level === 'string' ? data.level.slice(0, 20) : '', createdBy: caller.uid,
  });
  const password = randomPassword();
  let user = null, username = null;
  for (let i = 0; i < 6 && !user; i++) {
    username = `${slug(name)}.${String(crypto.randomInt(1000, 10000))}`;
    try {
      user = await ctx.auth.createUser({ email: `${username}@students.penpals.invalid`, displayName: name, password, emailVerified: true });
    } catch (e) {
      if (!(e && e.code === 'auth/email-already-exists')) throw e;
    }
  }
  if (!user) throw new AppError('internal', 'Could not create a unique username. Try again.');
  try {
    await ctx.auth.setCustomUserClaims(user.uid, { role: 'student', schoolId });
    doc.username = username;
    const batch = ctx.db.batch();
    batch.set(ctx.db.doc(`users/${user.uid}`), doc);
    audit(batch, ctx.db, { actor: caller.uid, action: 'createStudent', target: user.uid, meta: { schoolId } });
    await batch.commit();
  } catch (e) {
    await ctx.auth.deleteUser(user.uid).catch(() => {});
    throw e;
  }
  return { uid: user.uid, username, password };
}

async function resetStudentPassword(ctx, caller, data) {
  requireRole(caller, ['teacher', 'admin']);
  const studentUid = id(data && data.studentUid, 'Student');
  const snap = await ctx.db.doc(`users/${studentUid}`).get();
  if (!snap.exists || snap.data().role !== 'student') throw new AppError('not-found', 'Student not found.');
  if (caller.role === 'teacher' && snap.data().schoolId !== caller.schoolId) throw new AppError('permission-denied', 'This student is not at your school.');
  const password = randomPassword();
  await ctx.auth.updateUser(studentUid, { password });
  await ctx.auth.revokeRefreshTokens(studentUid);
  await audit(null, ctx.db, { actor: caller.uid, action: 'resetStudentPassword', target: studentUid, meta: {} });
  return { password };
}

// Self sign-up for adults. Needs a verified e-mail, no existing role, and the 18+ confirmation.
async function registerMember(ctx, caller, data) {
  if (caller.role) throw new AppError('failed-precondition', 'This account already has a role.');
  if (!caller.emailVerified) throw new AppError('failed-precondition', 'Please verify your email address first.');
  if (!data || data.confirmAdult !== true) throw new AppError('invalid-argument', 'You must confirm that you are 18 or older. Younger people join through a school.');
  const existing = await ctx.db.doc(`users/${caller.uid}`).get();
  if (existing.exists) throw new AppError('already-exists', 'You are already registered.');
  const name = displayName(data.displayName);
  const intro = typeof data.intro === 'string' ? data.intro.trim() : '';
  if (intro.length > 500) throw new AppError('invalid-argument', 'The introduction must be at most 500 characters.');
  const interests = Array.isArray(data.interests) ? data.interests.map(x => String(x).trim()).filter(Boolean) : [];
  if (interests.length > 10 || interests.some(x => x.length > 40)) throw new AppError('invalid-argument', 'Up to 10 interests, each at most 40 characters.');
  const settings = await getSettings(ctx.db);
  const flags = scan([intro].concat(interests).join('\n'), 'en', { bannedWords: settings.bannedWords });
  if (blocking(flags).length) throw new AppError('invalid-argument', 'Please remove contact details, links or handles from your profile.');
  const lang = langs(data.languagesLearning);
  const batch = ctx.db.batch();
  batch.set(ctx.db.doc(`users/${caller.uid}`), baseUser({ role: 'member', displayName: name, schoolId: '', country: country(data.country), ageGroup: 'adult', languagesLearning: lang }));
  batch.set(ctx.db.doc(`profiles/${caller.uid}`), { intro, interests, country: data.country.trim(), languagesLearning: lang, needsReview: reviewable(flags).length > 0 });
  audit(batch, ctx.db, { actor: caller.uid, action: 'registerMember', target: caller.uid, meta: {} });
  await batch.commit();
  await ctx.auth.setCustomUserClaims(caller.uid, { role: 'member' });
  return { ok: true, refreshToken: true }; // the app must call getIdToken(true) to receive the new role
}

// Admin gives the reviewer or admin role to an existing account.
async function setStaffRole(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const uid = id(data && data.uid, 'User');
  const role = data.role;
  if (role !== 'reviewer' && role !== 'admin') throw new AppError('invalid-argument', 'Role must be reviewer or admin.');
  if (uid === caller.uid) throw new AppError('failed-precondition', 'You cannot change your own role.');
  const target = await ctx.auth.getUser(uid).catch(() => null);
  if (!target) throw new AppError('not-found', 'Account not found.');
  await ctx.auth.setCustomUserClaims(uid, { role });
  await ctx.db.doc(`users/${uid}`).set(baseUser({ role, displayName: target.displayName || 'Reviewer', schoolId: '', country: '', ageGroup: 'adult', languagesLearning: [] }), { merge: true });
  await audit(null, ctx.db, { actor: caller.uid, action: 'setStaffRole', target: uid, meta: { role } });
  return { ok: true };
}

async function setTrusted(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const uid = id(data && data.uid, 'User');
  const snap = await ctx.db.doc(`users/${uid}`).get();
  if (!snap.exists || snap.data().role !== 'member') throw new AppError('not-found', 'Member not found.');
  const trusted = data.trusted === true;
  await ctx.db.doc(`users/${uid}`).update({ trusted, trustedRevoked: !trusted });
  await audit(null, ctx.db, { actor: caller.uid, action: 'setTrusted', target: uid, meta: { trusted } });
  return { ok: true };
}

module.exports = { createTeacher, createReviewer, resendSetupLink, createStudent, resetStudentPassword, registerMember, setStaffRole, setTrusted, randomPassword, baseUser };
