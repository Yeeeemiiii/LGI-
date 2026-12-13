'use strict';
// Pure decisions (no database): who may be paired, how a new letter is routed, when it is delivered,
// when a member becomes trusted. Everything is injected (settings, random numbers, time) so it is easy to test.
const { AppError } = require('./errors');

const DEFAULT_SETTINGS = {
  samplingRate: 5,            // trusted members: 1 in N unflagged letters is read before delivery
  trustedThreshold: 10,       // approved letters (none flagged) before a member becomes trusted
  trustedEnabled: true,       // admin kill switch
  transitMinHours: 24,        // postcard delay, random between min and max per letter
  transitMaxHours: 72,
  testMode: false,            // true: immediate delivery (staging)
  paused: false,              // true: no new requests, letters or deliveries
  dailyLetterLimit: 3,        // letters per person in any 24 hours
  maxActivePairings: 3,       // per person
  reviewApprovalsRequired: 2, // approvals from non-admin reviewers; one admin approval is always final
  bannedWords: [],
};

function withDefaults(doc) {
  const s = Object.assign({}, DEFAULT_SETTINGS, doc || {});
  // guard against nonsense values written by mistake
  const int = (v, d, min) => (Number.isFinite(v) && v >= min ? Math.floor(v) : d);
  s.samplingRate = int(s.samplingRate, DEFAULT_SETTINGS.samplingRate, 1);
  s.trustedThreshold = int(s.trustedThreshold, DEFAULT_SETTINGS.trustedThreshold, 1);
  s.dailyLetterLimit = int(s.dailyLetterLimit, DEFAULT_SETTINGS.dailyLetterLimit, 1);
  s.maxActivePairings = int(s.maxActivePairings, DEFAULT_SETTINGS.maxActivePairings, 1);
  s.reviewApprovalsRequired = int(s.reviewApprovalsRequired, DEFAULT_SETTINGS.reviewApprovalsRequired, 1);
  s.transitMinHours = int(s.transitMinHours, DEFAULT_SETTINGS.transitMinHours, 0);
  s.transitMaxHours = Math.max(s.transitMinHours, int(s.transitMaxHours, DEFAULT_SETTINGS.transitMaxHours, 0));
  if (!Array.isArray(s.bannedWords)) s.bannedWords = [];
  return s;
}

const isMinor = (u) => u && u.ageGroup === 'minor';

// Safeguarding by construction: students only write to students of OTHER schools, head teachers only to head
// teachers, adult members only to adult members. Minors only ever meet minors; adults never meet minors.
function canPair(a, b) {
  if (!a || !b) return { ok: false, reason: 'unknown_user' };
  if (a.uid && a.uid === b.uid) return { ok: false, reason: 'same_user' };
  if (a.status !== 'active' || b.status !== 'active') return { ok: false, reason: 'inactive_user' };
  if (a.role !== b.role) return { ok: false, reason: 'role_mismatch' };
  if (!['student', 'teacher', 'member'].includes(a.role)) return { ok: false, reason: 'role_cannot_write' };
  if (isMinor(a) !== isMinor(b)) return { ok: false, reason: 'adult_minor' };
  if (a.role === 'student' && a.schoolId && a.schoolId === b.schoolId) return { ok: false, reason: 'same_school' };
  return { ok: true };
}

// -> { status, reviewMode }
// Students: teacher first. Flagged or minor-involving letters: full review. Trusted adult members with no
// flags: sampled (1 in N goes to a reviewer, the rest goes straight to transit).
function routeNewLetter({ sender, pairing, flags, settings, rand }) {
  const reviewFlags = flags.filter(f => f.severity === 'review');
  if (sender.role === 'student') return { status: 'teacher_review', reviewMode: 'full' };
  const involvesMinor = isMinor(sender) || (pairing && pairing.ageGroup === 'minor');
  const sampledEligible = sender.role === 'member' && sender.trusted === true && settings.trustedEnabled
    && !involvesMinor && reviewFlags.length === 0;
  if (!sampledEligible) return { status: 'lgi_review', reviewMode: 'full' };
  const picked = Math.floor(rand() * settings.samplingRate) === 0; // exactly 1 in N
  return picked ? { status: 'lgi_review', reviewMode: 'sampled' } : { status: 'in_transit', reviewMode: 'sampled_out' };
}

// Postcard delay: random hours between min and max (test mode and test accounts: immediate).
function deliverAtMs({ nowMs, settings, testAccount, rand }) {
  if (settings.testMode || testAccount) return nowMs;
  const span = settings.transitMaxHours - settings.transitMinHours;
  const hours = settings.transitMinHours + rand() * span;
  return nowMs + Math.round(hours * 3600 * 1000);
}

// Two-reviewer rule: an admin approval is final. A non-admin reviewer's approval needs enough OTHER
// approvals (settings.reviewApprovalsRequired, default 2) from different people.
function applyApproval(letter, reviewer, settings) {
  const approvals = Array.isArray(letter.approvals) ? letter.approvals.slice() : [];
  if (reviewer.role === 'admin') return { final: true, approvals: Array.from(new Set(approvals.concat(reviewer.uid))) };
  if (reviewer.role !== 'reviewer') throw new AppError('permission-denied', 'Only reviewers and admins can review letters.');
  if (approvals.includes(reviewer.uid)) throw new AppError('failed-precondition', 'You have already approved this letter. A second reviewer is needed.');
  approvals.push(reviewer.uid);
  return { final: approvals.length >= settings.reviewApprovalsRequired, approvals };
}

// A member becomes trusted after N approved letters, none of them flagged. A revoked member stays revoked
// until an admin restores them (trustedRevoked).
function shouldBecomeTrusted(user, settings) {
  return user.role === 'member' && settings.trustedEnabled && !user.trusted && !user.trustedRevoked
    && (user.approvedLetterCount || 0) >= settings.trustedThreshold && (user.flaggedLetterCount || 0) === 0;
}

// Rolling 24-hour rate limit. recent = array of millisecond timestamps.
function pruneRecent(recent, nowMs) {
  return (Array.isArray(recent) ? recent : []).filter(ms => Number.isFinite(ms) && nowMs - ms < 24 * 3600 * 1000);
}
function checkDailyLimit(recent, nowMs, limit) {
  const kept = pruneRecent(recent, nowMs);
  return { ok: kept.length < limit, kept };
}

module.exports = {
  DEFAULT_SETTINGS, withDefaults, canPair, routeNewLetter, deliverAtMs, applyApproval,
  shouldBecomeTrusted, pruneRecent, checkDailyLimit, isMinor,
};
