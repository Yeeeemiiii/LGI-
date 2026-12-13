// One-time "set your password" links, and the e-mail that carries them.
// No password is ever e-mailed. A link holds a random token; only its SHA-256 hash is stored.
// The admin SDK and the mail sender are injected so this can be tested on the emulator with a fake sender.
const crypto = require('node:crypto');
const { AppError, normalise, DOMAIN } = require('./approve');

const SITE = 'https://lgimpact.org';
const VALID_DAYS = 7;
const MIN_PASSWORD = 10;
const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const isEmail = (s) => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.length <= 200;

function makeAccess(admin, { sendMail, now = () => Date.now() } = {}) {
  const auth = admin.auth();
  const db = admin.firestore();
  const FieldValue = admin.firestore.FieldValue;
  const Timestamp = admin.firestore.Timestamp;

  // Makes a fresh link for an account. Older unused links for the same account stop working.
  async function createSetupLink(uid, userId) {
    const old = await db.collection('passwordSetups').where('uid', '==', uid).where('used', '==', false).get();
    const batch = db.batch();
    old.docs.forEach((d) => batch.update(d.ref, { used: true, replaced: true }));
    const token = crypto.randomBytes(32).toString('base64url');
    batch.set(db.doc('passwordSetups/' + hash(token)), {
      uid, userId, used: false,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(now() + VALID_DAYS * 24 * 3600 * 1000),
    });
    await batch.commit();
    // The token sits after "#", so it is never sent to a server in the request or in referrer headers.
    return { link: SITE + '/set-password#' + token, validDays: VALID_DAYS };
  }

  function buildMail({ firstName, userId, link, validDays, toGuardian, role }) {
    if (role === 'tutor') {
      const text = [
        'Hello ' + (firstName || '') + ',',
        '',
        'Your tutor account at Languages for Growth and Impact (LGI) has been created.',
        '',
        'User ID: ' + userId,
        '',
        'To choose a password, open this link (valid for ' + validDays + ' days, it works once):',
        link,
        '',
        'After that, sign in at ' + SITE + '/login with the User ID and your password.',
        '',
        'We never ask for your password by e-mail. If you were not expecting this message, you can ignore it.',
        '',
        'LGI administration',
      ].join('\n');
      return { subject: 'Your LGI tutor account: set your password', text };
    }
    const who = firstName ? firstName : 'the student';
    const text = [
      toGuardian ? 'Hello,' : 'Hello ' + who + ',',
      '',
      toGuardian
        ? 'A student account at Languages for Growth and Impact (LGI) has been created for ' + who + '.'
        : 'Your student account at Languages for Growth and Impact (LGI) has been created.',
      '',
      'User ID: ' + userId,
      '',
      'To choose a password, open this link (valid for ' + validDays + ' days, it works once):',
      link,
      '',
      'After that, sign in at ' + SITE + '/login with the User ID and your password.',
      '',
      'We never ask for your password by e-mail. If you were not expecting this message, you can ignore it.',
      '',
      'LGI administration',
    ].join('\n');
    return { subject: 'Your LGI student account: set your password', text };
  }

  // Sends the link to each address. Returns who got it; never throws for a mail failure (the caller then shows the link to the admin).
  async function emailLink({ recipients, firstName, userId, link, validDays, minor, role }) {
    const sent = [];
    const failed = [];
    for (const to of recipients) {
      try {
        const m = buildMail({ firstName, userId, link, validDays, toGuardian: !!minor, role });
        await sendMail({ to, subject: m.subject, text: m.text });
        sent.push(to);
      } catch (e) {
        console.error('mail to one recipient failed', e && e.message);
        failed.push(to);
      }
    }
    return { sent, failed };
  }

  const uniqueEmails = (list) => [...new Set(list.filter(isEmail).map((s) => s.trim().toLowerCase()))];

  // After a registration was approved: link + e-mail to the student (adult) or to student and guardian (minor).
  async function afterApproval(registrationId, approved) {
    const reg = (await db.doc('registrations/' + registrationId).get()).data() || {};
    const minor = reg.ageGroup === 'minor';
    const recipients = uniqueEmails([reg.contactEmail, minor && reg.guardian ? reg.guardian.email : null]);
    const user = await auth.getUserByEmail(approved.userId + '@' + DOMAIN);
    const { link, validDays } = await createSetupLink(user.uid, approved.userId);
    const result = recipients.length
      ? await emailLink({ recipients, firstName: reg.firstName, userId: approved.userId, link, validDays, minor })
      : { sent: [], failed: [] };
    return {
      userId: approved.userId, studentNumber: approved.studentNumber, minor, validDays,
      emailedTo: result.sent,
      // The link is handed to the admin only when no e-mail went out, so it can be passed on another way.
      setupLink: result.sent.length ? null : link,
      mailProblem: result.sent.length ? (result.failed.length ? 'Not delivered to: ' + result.failed.join(', ') : null)
        : (recipients.length ? 'The e-mail could not be sent.' : 'No e-mail address on the registration.'),
    };
  }

  // Admin: send a fresh link for an existing student or tutor (lost mail, new e-mail address, ...).
  async function sendSetupLink({ userId, email }) {
    const id = normalise(userId);
    if (!id) throw new AppError('invalid-argument', 'userId is required.');
    let user;
    try { user = await auth.getUserByEmail(id + '@' + DOMAIN); } catch (e) { throw new AppError('not-found', 'No account ' + id + '.'); }
    const role = (user.customClaims || {}).role;
    if (!['student', 'tutor'].includes(role)) throw new AppError('permission-denied', 'Only student and tutor accounts can be handled here.');
    if (user.disabled) throw new AppError('failed-precondition', 'This account is disabled.');

    let firstName = null; let minor = false; let recipients = [];
    if (role === 'student') {
      const s = (await db.doc('students/' + user.uid).get()).data() || {};
      firstName = s.firstName || null; minor = s.ageGroup === 'minor';
      const regs = await db.collection('registrations').where('studentUid', '==', user.uid).limit(1).get();
      const reg = regs.empty ? {} : regs.docs[0].data();
      const priv = (await db.doc('studentPrivate/' + user.uid).get()).data() || {};
      recipients = uniqueEmails([reg.contactEmail, minor ? (priv.guardian || {}).email : null]);
    }
    if (role === 'tutor') {
      const t = (await db.doc('tutors/' + user.uid).get()).data() || {};
      firstName = t.name ? String(t.name).trim().split(/\s+/)[0] : null;
      recipients = uniqueEmails([t.contactEmail]);
    }
    if (email !== undefined && email !== null && String(email).trim() !== '') {
      if (!isEmail(email)) throw new AppError('invalid-argument', 'That e-mail address does not look right.');
      recipients = uniqueEmails([email]);   // an address typed by the admin replaces the stored ones
    }
    const { link, validDays } = await createSetupLink(user.uid, id);
    const result = recipients.length ? await emailLink({ recipients, firstName, userId: id, link, validDays, minor, role }) : { sent: [], failed: [] };
    return {
      userId: id, validDays, emailedTo: result.sent,
      setupLink: result.sent.length ? null : link,
      mailProblem: result.sent.length ? (result.failed.length ? 'Not delivered to: ' + result.failed.join(', ') : null)
        : (recipients.length ? 'The e-mail could not be sent.' : 'No e-mail address on file: type one, or pass the link on yourself.'),
    };
  }

  // Public (no sign-in): the person opens the link and chooses a password.
  async function completePasswordSetup({ token, password }) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw new AppError('invalid-argument', 'This link is not valid.');
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new AppError('invalid-argument', 'The password needs at least ' + MIN_PASSWORD + ' characters.');
    if (password.length > 128) throw new AppError('invalid-argument', 'The password is too long.');
    const ref = db.doc('passwordSetups/' + hash(token));
    const claimed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new AppError('not-found', 'This link is not valid.');
      const d = snap.data();
      if (d.used) throw new AppError('failed-precondition', 'This link was already used or replaced. Ask LGI for a new one.');
      if (d.expiresAt.toMillis() < now()) throw new AppError('deadline-exceeded', 'This link has expired. Ask LGI for a new one.');
      tx.update(ref, { used: true, usedAt: FieldValue.serverTimestamp() });
      return d;
    });
    try {
      const u = await auth.getUser(claimed.uid);
      if (u.disabled) throw new AppError('failed-precondition', 'This account is disabled.');
      await auth.updateUser(claimed.uid, { password });
      await auth.revokeRefreshTokens(claimed.uid);
    } catch (e) {
      await ref.update({ used: false }).catch(() => {});   // the link stays usable if the password could not be set
      throw e;
    }
    return { userId: claimed.userId };
  }

  return { createSetupLink, afterApproval, sendSetupLink, completePasswordSetup };
}

// Gmail sender (app password kept as a Firebase secret). nodemailer is loaded only when a mail is really sent.
function makeGmailSender({ user, password, fromName }) {
  let transport = null;
  return async function sendMail({ to, subject, text }) {
    if (!transport) {
      const nodemailer = require('nodemailer');
      transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass: password } });
    }
    await transport.sendMail({ from: '"' + fromName + '" <' + user + '>', to, subject, text });
  };
}

module.exports = { makeAccess, makeGmailSender, SITE, VALID_DAYS };
