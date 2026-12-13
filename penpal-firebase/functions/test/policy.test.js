const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/policy');
const { AppError } = require('../lib/errors');

const S = P.withDefaults({});
const u = (o) => Object.assign({ uid: 'x', status: 'active', role: 'member', ageGroup: 'adult' }, o);

test('settings: defaults and guards against nonsense values', () => {
  assert.equal(S.samplingRate, 5);
  assert.equal(S.trustedThreshold, 10);
  assert.equal(S.reviewApprovalsRequired, 2);
  const bad = P.withDefaults({ samplingRate: 0, transitMinHours: 50, transitMaxHours: 10, dailyLetterLimit: -3, bannedWords: 'x' });
  assert.equal(bad.samplingRate, 5);
  assert.equal(bad.dailyLetterLimit, 3);
  assert.ok(bad.transitMaxHours >= bad.transitMinHours);
  assert.deepEqual(bad.bannedWords, []);
});
test('pairing: students with students of other schools only', () => {
  const a = u({ uid: 'a', role: 'student', ageGroup: 'minor', schoolId: 's1' });
  const b = u({ uid: 'b', role: 'student', ageGroup: 'minor', schoolId: 's2' });
  assert.equal(P.canPair(a, b).ok, true);
  assert.equal(P.canPair(a, u({ uid: 'c', role: 'student', ageGroup: 'minor', schoolId: 's1' })).reason, 'same_school');
});
test('pairing: no adult with a minor, no role mixing, teachers only with teachers, members with members', () => {
  const kid = u({ uid: 'k', role: 'student', ageGroup: 'minor', schoolId: 's1' });
  const adultMember = u({ uid: 'm', role: 'member' });
  const teacher = u({ uid: 't', role: 'teacher', schoolId: 's1' });
  assert.equal(P.canPair(kid, adultMember).reason, 'role_mismatch');
  assert.equal(P.canPair(kid, teacher).reason, 'role_mismatch');
  assert.equal(P.canPair(teacher, adultMember).reason, 'role_mismatch');
  assert.equal(P.canPair(teacher, u({ uid: 't2', role: 'teacher', schoolId: 's2' })).ok, true);
  assert.equal(P.canPair(adultMember, u({ uid: 'm2', role: 'member' })).ok, true);
  // an 18+ student and a minor student must not be paired either
  const adultStudent = u({ uid: 'as', role: 'student', ageGroup: 'adult', schoolId: 's3' });
  assert.equal(P.canPair(kid, adultStudent).reason, 'adult_minor');
  // reviewers/admins never write letters
  assert.equal(P.canPair(u({ uid: 'r', role: 'reviewer' }), u({ uid: 'r2', role: 'reviewer' })).reason, 'role_cannot_write');
});
test('pairing: inactive and same user are refused', () => {
  assert.equal(P.canPair(u({ uid: 'a', status: 'suspended' }), u({ uid: 'b' })).reason, 'inactive_user');
  assert.equal(P.canPair(u({ uid: 'a' }), u({ uid: 'a' })).reason, 'same_user');
  assert.equal(P.canPair(null, u()).reason, 'unknown_user');
});
test('routing: students always go to their teacher first', () => {
  const r = P.routeNewLetter({ sender: u({ role: 'student', ageGroup: 'minor' }), pairing: { ageGroup: 'minor' }, flags: [], settings: S, rand: () => 0.9 });
  assert.deepEqual(r, { status: 'teacher_review', reviewMode: 'full' });
});
test('routing: untrusted or teacher or flagged letters get full LGI review', () => {
  const rand = () => 0.9;
  assert.deepEqual(P.routeNewLetter({ sender: u({ trusted: false }), pairing: {}, flags: [], settings: S, rand }), { status: 'lgi_review', reviewMode: 'full' });
  assert.deepEqual(P.routeNewLetter({ sender: u({ role: 'teacher' }), pairing: {}, flags: [], settings: S, rand }), { status: 'lgi_review', reviewMode: 'full' });
  const flagged = [{ severity: 'review', type: 'money', match: 'paypal' }];
  assert.deepEqual(P.routeNewLetter({ sender: u({ trusted: true }), pairing: {}, flags: flagged, settings: S, rand }), { status: 'lgi_review', reviewMode: 'full' });
});
test('routing: trusted members are sampled, exactly 1 in N is read', () => {
  const trusted = u({ trusted: true });
  assert.deepEqual(P.routeNewLetter({ sender: trusted, pairing: {}, flags: [], settings: S, rand: () => 0.0 }), { status: 'lgi_review', reviewMode: 'sampled' });
  assert.deepEqual(P.routeNewLetter({ sender: trusted, pairing: {}, flags: [], settings: S, rand: () => 0.19 }), { status: 'lgi_review', reviewMode: 'sampled' });
  assert.deepEqual(P.routeNewLetter({ sender: trusted, pairing: {}, flags: [], settings: S, rand: () => 0.2 }), { status: 'in_transit', reviewMode: 'sampled_out' });
  assert.deepEqual(P.routeNewLetter({ sender: trusted, pairing: {}, flags: [], settings: P.withDefaults({ trustedEnabled: false }), rand: () => 0.9 }), { status: 'lgi_review', reviewMode: 'full' });
  // letters involving minors are never sampled
  assert.deepEqual(P.routeNewLetter({ sender: trusted, pairing: { ageGroup: 'minor' }, flags: [], settings: S, rand: () => 0.9 }), { status: 'lgi_review', reviewMode: 'full' });
});
test('delivery time: 24 to 72 hours, immediate in test mode or for test accounts', () => {
  const nowMs = 1_000_000;
  assert.equal(P.deliverAtMs({ nowMs, settings: S, testAccount: false, rand: () => 0 }), nowMs + 24 * 3600 * 1000);
  assert.equal(P.deliverAtMs({ nowMs, settings: S, testAccount: false, rand: () => 1 }), nowMs + 72 * 3600 * 1000);
  assert.equal(P.deliverAtMs({ nowMs, settings: P.withDefaults({ testMode: true }), testAccount: false, rand: () => 0.5 }), nowMs);
  assert.equal(P.deliverAtMs({ nowMs, settings: S, testAccount: true, rand: () => 0.5 }), nowMs);
});
test('approval: an admin is final; a reviewer needs a second, different approver', () => {
  const letter = { approvals: [] };
  assert.deepEqual(P.applyApproval(letter, { uid: 'adm', role: 'admin' }, S), { final: true, approvals: ['adm'] });
  const first = P.applyApproval(letter, { uid: 'rev1', role: 'reviewer' }, S);
  assert.deepEqual(first, { final: false, approvals: ['rev1'] });
  assert.throws(() => P.applyApproval({ approvals: ['rev1'] }, { uid: 'rev1', role: 'reviewer' }, S), AppError);
  assert.deepEqual(P.applyApproval({ approvals: ['rev1'] }, { uid: 'rev2', role: 'reviewer' }, S), { final: true, approvals: ['rev1', 'rev2'] });
  assert.deepEqual(P.applyApproval({ approvals: ['rev1'] }, { uid: 'adm', role: 'admin' }, S), { final: true, approvals: ['rev1', 'adm'] });
  assert.deepEqual(P.applyApproval(letter, { uid: 'rev1', role: 'reviewer' }, P.withDefaults({ reviewApprovalsRequired: 1 })), { final: true, approvals: ['rev1'] });
  assert.throws(() => P.applyApproval(letter, { uid: 'x', role: 'teacher' }, S), AppError);
});
test('trusted: after 10 approved letters with none flagged; never when revoked or disabled', () => {
  const m = u({ approvedLetterCount: 10, flaggedLetterCount: 0 });
  assert.equal(P.shouldBecomeTrusted(m, S), true);
  assert.equal(P.shouldBecomeTrusted(u({ approvedLetterCount: 9 }), S), false);
  assert.equal(P.shouldBecomeTrusted(u({ approvedLetterCount: 12, flaggedLetterCount: 1 }), S), false);
  assert.equal(P.shouldBecomeTrusted(u({ approvedLetterCount: 12, trustedRevoked: true }), S), false);
  assert.equal(P.shouldBecomeTrusted(m, P.withDefaults({ trustedEnabled: false })), false);
  assert.equal(P.shouldBecomeTrusted(u({ role: 'student', approvedLetterCount: 50 }), S), false);
});
test('daily limit: rolling 24 hours', () => {
  const now = 100 * 3600 * 1000;
  const recent = [now - 25 * 3600 * 1000, now - 5 * 3600 * 1000, now - 1 * 3600 * 1000];
  const r = P.checkDailyLimit(recent, now, 3);
  assert.equal(r.ok, true);
  assert.equal(r.kept.length, 2);
  assert.equal(P.checkDailyLimit([now - 1, now - 2, now - 3], now, 3).ok, false);
  assert.equal(P.checkDailyLimit(undefined, now, 1).ok, true);
});
