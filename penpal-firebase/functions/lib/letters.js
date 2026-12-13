'use strict';
const { AppError } = require('./errors');
const { requireRole, str, id, getSettings, audit, ts, FieldValue } = require('./common');
const { normalise, checkLength } = require('./text');
const { scan, blocking, reviewable } = require('./filter');
const P = require('./policy');

const MESSAGES = {
  too_short: (r) => `Your letter is too short: please write at least ${r.min} ${r.unit}.`,
  too_long: (r) => `Your letter is too long: please keep it under ${r.max} ${r.unit}.`,
};

// The writer presses send. The draft is validated and becomes a real letter (written only here, never by the browser).
// Contact details block the letter with a clear message; the draft stays so the writer can fix it.
async function submitDraft(ctx, caller, data) {
  requireRole(caller, ['student', 'teacher', 'member']);
  const draftId = id(data && data.draftId, 'Draft');
  const nowMs = ctx.now().getTime();
  const blockedAudit = [];
  const result = await ctx.db.runTransaction(async (tx) => {
    const draftRef = ctx.db.doc(`drafts/${draftId}`);
    const draftSnap = await tx.get(draftRef);
    if (!draftSnap.exists || draftSnap.data().ownerUid !== caller.uid) throw new AppError('not-found', 'Draft not found.');
    const draft = draftSnap.data();
    const pairRef = ctx.db.doc(`pairings/${draft.pairId}`);
    const [pairSnap, meSnap, settings] = await Promise.all([tx.get(pairRef), tx.get(ctx.db.doc(`users/${caller.uid}`)), getSettings(ctx.db, tx)]);
    if (settings.paused) throw new AppError('failed-precondition', 'Sending is paused right now. Your draft is saved.');
    if (!pairSnap.exists) throw new AppError('not-found', 'Pairing not found.');
    const pairing = pairSnap.data();
    if (pairing.status !== 'active' || !pairing.memberUids.includes(caller.uid)) throw new AppError('failed-precondition', 'You can only write in an active pairing.');
    const sender = Object.assign({ uid: caller.uid }, meSnap.data() || {});
    if (sender.status !== 'active') throw new AppError('failed-precondition', 'This account is not active.');
    const toUid = pairing.memberUids.find(u => u !== caller.uid);
    const recipientSnap = await tx.get(ctx.db.doc(`users/${toUid}`));
    if (!recipientSnap.exists || recipientSnap.data().status !== 'active') throw new AppError('failed-precondition', 'Your penpal cannot receive letters right now.');

    const body = normalise(draft.body);
    const len = checkLength(body, pairing.language);
    if (!len.ok) throw new AppError('invalid-argument', MESSAGES[len.reason] ? MESSAGES[len.reason](len) : 'Unsupported language.', { reason: len.reason, count: len.count });
    const flags = scan(body, pairing.language, { bannedWords: settings.bannedWords });
    if (blocking(flags).length) {
      blockedAudit.push({ actor: caller.uid, action: 'letterBlocked', target: draftId, meta: { types: blocking(flags).map(f => f.type) } });
      throw new AppError('invalid-argument', 'Please remove contact details, links and social handles from your letter. Letters must not contain them.', { types: blocking(flags).map(f => f.type) });
    }
    const rate = P.checkDailyLimit(sender.recentSends, nowMs, settings.dailyLetterLimit);
    if (!rate.ok) throw new AppError('resource-exhausted', `You can send at most ${settings.dailyLetterLimit} letters in 24 hours.`);

    const route = P.routeNewLetter({ sender, pairing, flags, settings, rand: ctx.rand });
    const letterRef = ctx.db.collection('letters').doc();
    const reviewFlags = reviewable(flags);
    const letter = {
      pairId: draft.pairId, fromUid: caller.uid, toUid,
      fromSchoolId: sender.role === 'student' ? sender.schoolId : '', // only students have a teacher reviewing their letters
      body, length: len.count, language: pairing.language, status: route.status, reviewMode: route.reviewMode,
      flags: reviewFlags, rejectionReason: null, teacherReviewedBy: null, approvals: [],
      sentAt: ts(nowMs), deliverAt: null, deliveredAt: null, reported: false,
    };
    if (route.status === 'in_transit') {
      const due = P.deliverAtMs({ nowMs, settings, testAccount: sender.testAccount === true, rand: ctx.rand });
      letter.deliverAt = ts(due);
      if (due <= nowMs) { letter.status = 'delivered'; letter.deliveredAt = ts(nowMs); } // test mode: no waiting for the scheduled job
    }
    tx.set(letterRef, letter);
    tx.delete(draftRef);
    const userUpdate = { recentSends: rate.kept.concat(nowMs) };
    if (reviewFlags.length) userUpdate.flaggedLetterCount = (sender.flaggedLetterCount || 0) + 1;
    tx.update(ctx.db.doc(`users/${caller.uid}`), userUpdate);
    audit(tx, ctx.db, { actor: caller.uid, action: 'letterSubmitted', target: letterRef.id, meta: { status: route.status, mode: route.reviewMode, flags: reviewFlags.map(f => f.type) } });
    return { letterId: letterRef.id, status: route.status };
  }).catch(async (e) => {
    for (const a of blockedAudit) await audit(null, ctx.db, a);
    throw e;
  });
  return result;
}

// The student's head teacher approves or rejects a student's letter (safety and policy only, never an edit).
async function teacherReview(ctx, caller, data) {
  requireRole(caller, ['teacher']);
  const letterId = id(data && data.letterId, 'Letter');
  const approve = data.decision === 'approve';
  if (!approve && data.decision !== 'reject') throw new AppError('invalid-argument', 'Decision must be approve or reject.');
  const reason = approve ? null : str(data.reason, 'Reason', { min: 3, max: 500 });
  const ref = ctx.db.doc(`letters/${letterId}`);
  return ctx.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError('not-found', 'Letter not found.');
    const l = snap.data();
    if (l.status !== 'teacher_review') throw new AppError('failed-precondition', 'This letter is not waiting for a teacher.');
    if (!caller.schoolId || l.fromSchoolId !== caller.schoolId) throw new AppError('permission-denied', 'This student is not at your school.');
    if (approve) tx.update(ref, { status: 'lgi_review', teacherReviewedBy: caller.uid });
    else tx.update(ref, { status: 'rejected', rejectionReason: reason, teacherReviewedBy: caller.uid });
    audit(tx, ctx.db, { actor: caller.uid, action: approve ? 'teacherApproved' : 'teacherRejected', target: letterId, meta: {} });
    return { status: approve ? 'lgi_review' : 'rejected' };
  });
}

// LGI review. A rejection is final for any reviewer. An approval by an admin is final; a reviewer's approval
// needs a second, different approver (setting reviewApprovalsRequired). Final approval starts the postcard delay.
async function lgiReview(ctx, caller, data) {
  requireRole(caller, ['reviewer', 'admin']);
  const letterId = id(data && data.letterId, 'Letter');
  const approve = data.decision === 'approve';
  if (!approve && data.decision !== 'reject') throw new AppError('invalid-argument', 'Decision must be approve or reject.');
  const reason = approve ? null : str(data.reason, 'Reason', { min: 3, max: 500 });
  const ref = ctx.db.doc(`letters/${letterId}`);
  const nowMs = ctx.now().getTime();
  return ctx.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError('not-found', 'Letter not found.');
    const l = snap.data();
    if (l.status !== 'lgi_review') throw new AppError('failed-precondition', 'This letter is not waiting for LGI review.');
    if (l.fromUid === caller.uid || l.toUid === caller.uid) throw new AppError('permission-denied', 'You cannot review your own letters.');
    const settings = await getSettings(ctx.db, tx);
    const senderSnap = await tx.get(ctx.db.doc(`users/${l.fromUid}`));
    const sender = Object.assign({ uid: l.fromUid }, senderSnap.data() || {});
    if (!approve) {
      tx.update(ref, { status: 'rejected', rejectionReason: reason, lgiReviewedBy: caller.uid });
      audit(tx, ctx.db, { actor: caller.uid, action: 'lgiRejected', target: letterId, meta: {} });
      return { status: 'rejected' };
    }
    const decision = P.applyApproval(l, { uid: caller.uid, role: caller.role }, settings);
    if (!decision.final) {
      tx.update(ref, { approvals: decision.approvals });
      audit(tx, ctx.db, { actor: caller.uid, action: 'lgiApprovedFirst', target: letterId, meta: {} });
      return { status: 'lgi_review', approvals: decision.approvals.length };
    }
    const dueMs = P.deliverAtMs({ nowMs, settings, testAccount: sender.testAccount === true, rand: ctx.rand });
    const immediate = dueMs <= nowMs; // test mode: deliver now instead of waiting for the scheduled job
    tx.update(ref, {
      status: immediate ? 'delivered' : 'in_transit', approvals: decision.approvals, lgiReviewedBy: caller.uid, postmarkedAt: ts(nowMs),
      deliverAt: ts(dueMs), deliveredAt: immediate ? ts(nowMs) : null,
    });
    const count = (sender.approvedLetterCount || 0) + 1;
    const update = { approvedLetterCount: count };
    if (P.shouldBecomeTrusted(Object.assign({}, sender, { approvedLetterCount: count }), settings)) update.trusted = true;
    tx.update(ctx.db.doc(`users/${l.fromUid}`), update);
    audit(tx, ctx.db, { actor: caller.uid, action: 'lgiApproved', target: letterId, meta: { becameTrusted: update.trusted === true } });
    return { status: immediate ? 'delivered' : 'in_transit' };
  });
}

// The recipient (or sender) reports a letter. It goes to the top of the admin's list and the sender loses trusted status.
// Admin closes a report after looking at it. The report is kept (status resolved) for the record.
async function resolveReport(ctx, caller, data) {
  requireRole(caller, ['admin']);
  const reportId = id(data && data.reportId, 'Report');
  const note = data && data.note ? str(data.note, 'Note', { min: 1, max: 2000 }) : '';
  const ref = ctx.db.doc(`reports/${reportId}`);
  return ctx.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError('not-found', 'Report not found.');
    if (snap.data().status !== 'open') throw new AppError('failed-precondition', 'This report is already closed.');
    tx.update(ref, { status: 'resolved', resolvedBy: caller.uid, resolvedAt: FieldValue.serverTimestamp(), resolutionNote: note });
    audit(tx, ctx.db, { actor: caller.uid, action: 'reportResolved', target: reportId, meta: {} });
    return { status: 'resolved' };
  });
}

async function reportLetter(ctx, caller, data) {
  requireRole(caller, ['student', 'teacher', 'member']);
  const letterId = id(data && data.letterId, 'Letter');
  const reason = str(data.reason, 'Reason', { min: 3, max: 2000 });
  const ref = ctx.db.doc(`letters/${letterId}`);
  return ctx.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new AppError('not-found', 'Letter not found.');
    const l = snap.data();
    if (l.toUid !== caller.uid && l.fromUid !== caller.uid) throw new AppError('permission-denied', 'You can only report your own letters.');
    const senderRef = ctx.db.doc(`users/${l.fromUid}`);
    const sender = await tx.get(senderRef);
    const reportRef = ctx.db.collection('reports').doc();
    tx.set(reportRef, { reporterUid: caller.uid, letterId, pairId: l.pairId, reason, status: 'open', priority: 'high', createdAt: FieldValue.serverTimestamp() });
    tx.update(ref, { reported: true });
    if (sender.exists && sender.data().role === 'member' && l.toUid === caller.uid) {
      tx.update(senderRef, { trusted: false, trustedRevoked: true });
    }
    audit(tx, ctx.db, { actor: caller.uid, action: 'letterReported', target: letterId, meta: {} });
    return { reportId: reportRef.id };
  });
}

// Scheduled every 15 minutes: letters whose postcard delay is over arrive (exactly as written).
async function deliverDue(ctx) {
  const settings = await getSettings(ctx.db);
  if (settings.paused) return { delivered: 0, paused: true };
  const nowMs = ctx.now().getTime();
  const due = await ctx.db.collection('letters').where('status', '==', 'in_transit').where('deliverAt', '<=', ts(nowMs)).limit(300).get();
  if (due.empty) return { delivered: 0 };
  const batch = ctx.db.batch();
  due.docs.forEach(d => batch.update(d.ref, { status: 'delivered', deliveredAt: ts(nowMs) }));
  await batch.commit();
  return { delivered: due.size };
}

module.exports = { submitDraft, teacherReview, lgiReview, reportLetter, deliverDue, resolveReport };
