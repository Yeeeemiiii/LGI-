'use strict';
const { AppError } = require('./errors');
const { requireRole, id, getSettings, audit, FieldValue } = require('./common');
const { canPair, isMinor } = require('./policy');
const { LANGS } = require('./text');

const LIVE = ['requested', 'accepted', 'active'];

async function userDoc(db, uid) {
  const s = await db.doc(`users/${uid}`).get();
  return s.exists ? Object.assign({ uid }, s.data()) : null;
}
async function livePairings(db, uid) {
  const q = await db.collection('pairings').where('memberUids', 'array-contains', uid).get();
  return q.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(p => LIVE.includes(p.status));
}

// A person asks for a penpal in one language. The system looks for a compatible open request; if it finds one,
// both people get a pairing in status 'requested' that each side must accept. No directory, no browsing.
// Minors never request for themselves: their head teacher requests for them (forUid).
async function requestPenpal(ctx, caller, data) {
  requireRole(caller, ['student', 'teacher', 'member']);
  const language = data && data.language;
  if (!LANGS.includes(language)) throw new AppError('invalid-argument', 'Choose a language: ' + LANGS.join(', ') + '.');
  let subjectUid = caller.uid;
  if (data.forUid && data.forUid !== caller.uid) {
    if (caller.role !== 'teacher') throw new AppError('permission-denied', 'Only a head teacher can ask for a penpal for a student.');
    subjectUid = id(data.forUid, 'Student');
  }
  const settings = await getSettings(ctx.db);
  if (settings.paused) throw new AppError('failed-precondition', 'Penpal matching is paused right now.');
  const me = await userDoc(ctx.db, subjectUid);
  if (!me || me.status !== 'active') throw new AppError('failed-precondition', 'This account is not active.');
  if (subjectUid !== caller.uid && !(me.role === 'student' && me.schoolId === caller.schoolId)) {
    throw new AppError('permission-denied', 'This student is not at your school.');
  }
  if (subjectUid === caller.uid && me.role === 'student' && isMinor(me)) {
    throw new AppError('permission-denied', 'Your head teacher asks for a penpal on your behalf.');
  }
  const mine = await livePairings(ctx.db, subjectUid);
  if (mine.length >= settings.maxActivePairings) throw new AppError('resource-exhausted', `At most ${settings.maxActivePairings} penpals at a time.`);
  const open = await ctx.db.collection('penpalRequests').where('from', '==', subjectUid).where('status', '==', 'open').get();
  if (open.docs.some(d => d.data().language === language)) throw new AppError('already-exists', 'You already have an open request in this language.');

  // candidates: open requests in this language from compatible people
  const cands = await ctx.db.collection('penpalRequests').where('language', '==', language).where('status', '==', 'open').limit(50).get();
  const pairedWith = new Set(); // anyone I already have a live pairing with
  mine.forEach(p => p.memberUids.forEach(u => pairedWith.add(u)));
  const usable = [];
  for (const c of cands.docs) {
    const from = c.data().from;
    if (from === subjectUid || pairedWith.has(from)) continue;
    const other = await userDoc(ctx.db, from);
    if (!other || !canPair(me, other).ok) continue;
    if ((await livePairings(ctx.db, from)).length >= settings.maxActivePairings) continue;
    usable.push({ ref: c.ref, other, sameCountry: other.country === me.country });
  }
  // prefer a different country, then a random choice
  usable.sort((a, b) => (a.sameCountry - b.sameCountry) || (ctx.rand() - 0.5));

  const newReq = ctx.db.collection('penpalRequests').doc();
  for (const cand of usable) {
    const pairRef = ctx.db.collection('pairings').doc();
    const matched = await ctx.db.runTransaction(async (tx) => {
      const fresh = await tx.get(cand.ref);
      if (!fresh.exists || fresh.data().status !== 'open') return false;
      tx.set(newReq, { from: subjectUid, requestedBy: caller.uid, language, status: 'matched', suggestedUid: cand.other.uid, pairId: pairRef.id, createdAt: FieldValue.serverTimestamp() });
      tx.update(cand.ref, { status: 'matched', suggestedUid: subjectUid, pairId: pairRef.id });
      tx.set(pairRef, {
        memberUids: [subjectUid, cand.other.uid], language, type: me.role, ageGroup: isMinor(me) ? 'minor' : 'adult', status: 'requested',
        // schools of both members, so a head teacher can find the pairings of their own students (rules cannot look this up)
        schoolIds: [me.schoolId, cand.other.schoolId].filter((x, i, a) => x && a.indexOf(x) === i),
        acceptedBy: [], memberProfiles: {}, requestIds: { [subjectUid]: newReq.id, [cand.other.uid]: cand.ref.id },
        createdBy: 'system', createdAt: FieldValue.serverTimestamp(),
      });
      audit(tx, ctx.db, { actor: caller.uid, action: 'pairingSuggested', target: pairRef.id, meta: { language } });
      return true;
    });
    if (matched) return { requestId: newReq.id, matched: true, pairId: pairRef.id };
  }
  await newReq.set({ from: subjectUid, requestedBy: caller.uid, language, status: 'open', suggestedUid: null, pairId: null, createdAt: FieldValue.serverTimestamp() });
  return { requestId: newReq.id, matched: false };
}

function profileSnapshot(user, profile) {
  const snap = { displayName: user.displayName || '', country: user.country || '' };
  if (profile) { snap.intro = profile.intro || ''; snap.interests = profile.interests || []; }
  return snap;
}

// Accept or decline a suggested pairing. A minor student can never answer for themselves: their head teacher does
// (forUid). When both sides have accepted the pairing becomes active and each partner's short intro is copied into
// it, so partners can read it without any public member list.
async function respondToPairing(ctx, caller, data) {
  requireRole(caller, ['student', 'teacher', 'member']);
  const pairId = id(data && data.pairId, 'Pairing');
  const accept = data.accept === true;
  const pairRef = ctx.db.doc(`pairings/${pairId}`);
  return ctx.db.runTransaction(async (tx) => {
    const ps = await tx.get(pairRef);
    if (!ps.exists) throw new AppError('not-found', 'Pairing not found.');
    const p = ps.data();
    if (p.status !== 'requested') throw new AppError('failed-precondition', 'This pairing is no longer waiting for an answer.');
    const actingFor = data.forUid && data.forUid !== caller.uid ? data.forUid : caller.uid;
    if (!p.memberUids.includes(actingFor)) throw new AppError('permission-denied', 'You are not part of this pairing.');
    const actorUser = await tx.get(ctx.db.doc(`users/${actingFor}`));
    const au = actorUser.data() || {};
    if (actingFor !== caller.uid) {
      if (!(caller.role === 'teacher' && au.role === 'student' && au.schoolId === caller.schoolId)) throw new AppError('permission-denied', 'This student is not at your school.');
    } else if (au.role === 'student' && isMinor(au)) {
      throw new AppError('permission-denied', 'Your head teacher answers for you.');
    }
    if (p.acceptedBy.includes(actingFor)) throw new AppError('already-exists', 'Already answered.');
    const other = p.memberUids.find(u => u !== actingFor);
    if (!accept) {
      tx.update(pairRef, { status: 'ended', endedReason: 'declined', endedBy: caller.uid });
      tx.update(ctx.db.doc(`penpalRequests/${p.requestIds[actingFor]}`), { status: 'closed' });
      tx.update(ctx.db.doc(`penpalRequests/${p.requestIds[other]}`), { status: 'open', suggestedUid: null, pairId: null }); // the other person can be matched again
      audit(tx, ctx.db, { actor: caller.uid, action: 'pairingDeclined', target: pairId, meta: {} });
      return { status: 'ended' };
    }
    const acceptedBy = p.acceptedBy.concat(actingFor);
    if (acceptedBy.length < 2) {
      tx.update(pairRef, { acceptedBy });
      return { status: 'requested' };
    }
    const [uA, uB] = p.memberUids;
    const reads = await Promise.all([uA, uB].map(u => tx.getAll(ctx.db.doc(`users/${u}`), ctx.db.doc(`profiles/${u}`))));
    const memberProfiles = {};
    [uA, uB].forEach((u, i) => { memberProfiles[u] = profileSnapshot(reads[i][0].data() || {}, reads[i][1].exists ? reads[i][1].data() : null); });
    tx.update(pairRef, { acceptedBy, status: 'active', activatedAt: FieldValue.serverTimestamp(), memberProfiles });
    Object.values(p.requestIds).forEach(rid => tx.update(ctx.db.doc(`penpalRequests/${rid}`), { status: 'closed' }));
    audit(tx, ctx.db, { actor: caller.uid, action: 'pairingActivated', target: pairId, meta: {} });
    return { status: 'active' };
  });
}

// Either partner (or an admin) ends a pairing. Letters still waiting for review or delivery are stopped.
async function endPairing(ctx, caller, data) {
  const pairId = id(data && data.pairId, 'Pairing');
  const pairRef = ctx.db.doc(`pairings/${pairId}`);
  const snap = await pairRef.get();
  if (!snap.exists) throw new AppError('not-found', 'Pairing not found.');
  const p = snap.data();
  const allowed = caller.role === 'admin' || p.memberUids.includes(caller.uid)
    || (caller.role === 'teacher' && (await Promise.all(p.memberUids.map(u => userDoc(ctx.db, u)))).some(u => u && u.role === 'student' && u.schoolId === caller.schoolId));
  if (!allowed) throw new AppError('permission-denied', 'You are not allowed to end this pairing.');
  if (p.status === 'ended') return { status: 'ended' };
  const reason = data.block === true ? 'blocked' : 'ended';
  const letters = await ctx.db.collection('letters').where('pairId', '==', pairId).get();
  const batch = ctx.db.batch();
  batch.update(pairRef, { status: 'ended', endedReason: reason, endedBy: caller.uid });
  letters.docs.filter(d => ['teacher_review', 'lgi_review', 'in_transit'].includes(d.data().status))
    .forEach(d => batch.update(d.ref, { status: 'rejected', rejectionReason: 'pairing_ended' }));
  audit(batch, ctx.db, { actor: caller.uid, action: 'pairingEnded', target: pairId, meta: { reason } });
  await batch.commit();
  return { status: 'ended' };
}

module.exports = { requestPenpal, respondToPairing, endPairing, LIVE };
