import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'

// Plain Firestore reads. Every query repeats the condition the security rules require, because rules are not filters.
const toMs = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0)
export const fmtDate = (t) => (t && typeof t.toDate === 'function' ? t.toDate().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export async function fetchPairings(uid) {
  const snap = await getDocs(query(collection(penpalDb, 'pairings'), where('memberUids', 'array-contains', uid)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))
}

export async function fetchPairing(pairId) {
  const snap = await getDoc(doc(penpalDb, 'pairings', pairId))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export async function fetchOpenRequests(uid) {
  const snap = await getDocs(query(collection(penpalDb, 'penpalRequests'), where('from', '==', uid), where('status', '==', 'open')))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt))
}

// Letters of one pairing: what I sent (any status) and what I received (only after delivery).
export async function fetchLetters(uid, pairId) {
  const [sent, received] = await Promise.all([
    getDocs(query(collection(penpalDb, 'letters'), where('fromUid', '==', uid))),
    getDocs(query(collection(penpalDb, 'letters'), where('toUid', '==', uid), where('status', '==', 'delivered')))
  ])
  const mine = sent.docs.map((d) => ({ id: d.id, ...d.data(), mine: true }))
  const theirs = received.docs.map((d) => ({ id: d.id, ...d.data(), mine: false }))
  return mine.concat(theirs)
    .filter((l) => l.pairId === pairId)
    .sort((a, b) => (toMs(b.mine ? b.sentAt : b.deliveredAt)) - (toMs(a.mine ? a.sentAt : a.deliveredAt)))
}

export async function fetchLetter(id) {
  const snap = await getDoc(doc(penpalDb, 'letters', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export const draftId = (pairId, uid) => `${pairId}_${uid}`

export async function fetchDraft(pairId, uid) {
  try {
    const snap = await getDoc(doc(penpalDb, 'drafts', draftId(pairId, uid)))
    return snap.exists() ? snap.data() : null
  } catch (e) {
    return null
  }
}

export const isMinorStudent = (role, profile) => role === 'student' && Boolean(profile) && profile.ageGroup === 'minor'

export function partnerOf(pairing, uid) {
  const otherUid = (pairing.memberUids || []).find((u) => u !== uid)
  const p = (pairing.memberProfiles && pairing.memberProfiles[otherUid]) || {}
  return { uid: otherUid, name: p.displayName || '', country: p.country || '', intro: p.intro || '', interests: p.interests || [] }
}
