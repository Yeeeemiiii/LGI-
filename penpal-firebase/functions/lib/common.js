'use strict';
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { AppError } = require('./errors');
const { withDefaults } = require('./policy');

// ctx = { db, auth, now: () => Date, rand: () => number in [0,1) }  (injected, so tests control time and chance)
// caller = { uid, role, schoolId, emailVerified } taken from the verified sign-in token.

function callerFrom(request) {
  if (!request || !request.auth) throw new AppError('unauthenticated', 'Please sign in.');
  const t = request.auth.token || {};
  return { uid: request.auth.uid, role: t.role || '', schoolId: t.schoolId || '', emailVerified: t.email_verified === true };
}

function requireRole(caller, roles) {
  if (!roles.includes(caller.role)) throw new AppError('permission-denied', 'You are not allowed to do this.');
}

function str(v, name, { min = 1, max = 200 } = {}) {
  if (typeof v !== 'string') throw new AppError('invalid-argument', `${name} is required.`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new AppError('invalid-argument', `${name} must be ${min} to ${max} characters.`);
  return s;
}

function id(v, name) {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) throw new AppError('invalid-argument', `${name} is invalid.`);
  return v;
}

// First name or pen name: letters, marks, spaces, hyphen, apostrophe. No digits, no @, no links.
function displayName(v) {
  const s = str(v, 'Name', { min: 1, max: 40 });
  if (!/^[\p{L}\p{M}][\p{L}\p{M} '’-]*$/u.test(s)) throw new AppError('invalid-argument', 'Use a first name or pen name with letters only.');
  return s;
}

async function getSettings(db, tx) {
  const ref = db.doc('settings/platform');
  const snap = tx ? await tx.get(ref) : await ref.get();
  return withDefaults(snap.exists ? snap.data() : {});
}

function audit(writer, db, entry) {
  const ref = db.collection('auditLog').doc();
  const doc = Object.assign({ at: FieldValue.serverTimestamp() }, entry);
  if (writer && typeof writer.set === 'function') writer.set(ref, doc);
  else return ref.set(doc);
}

const ts = (ms) => Timestamp.fromMillis(ms);

module.exports = { callerFrom, requireRole, str, id, displayName, getSettings, audit, ts, FieldValue, Timestamp };
