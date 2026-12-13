// Reads and writes for the portal (Firestore project lgi-portal). Security is enforced by the
// Firestore rules (portal-firebase/firestore.rules); these queries are written to match them.
import { collection, query, where, getDocs, getDoc, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { portalDb, portalFunctions } from '../../firebasePortal'

const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))

export async function getTutorClasses(tutorUid) {
  return list(await getDocs(query(collection(portalDb, 'classes'), where('tutorUid', '==', tutorUid))))
}

export async function getTutorStudents(tutorUid) {
  const rows = list(await getDocs(query(collection(portalDb, 'students'), where('tutorUids', 'array-contains', tutorUid))))
  return rows.sort((a, b) => (a.studentNumber || 0) - (b.studentNumber || 0))
}

// Student: all own enrollments. Tutor: only the ones they teach (pass tutorUid).
export async function getEnrollments(studentUid, tutorUid) {
  const col = collection(portalDb, 'students', studentUid, 'enrollments')
  const snap = await getDocs(tutorUid ? query(col, where('tutorUid', '==', tutorUid)) : col)
  return list(snap).sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')))
}

export async function getResults(studentUid, enrollmentId) {
  return list(await getDocs(collection(portalDb, 'students', studentUid, 'enrollments', enrollmentId, 'results')))
}

export async function addManualResult(studentUid, enrollmentId, tutorUid, { title, score, maxScore, feedback }) {
  const data = {
    source: 'manual', markedBy: tutorUid, title: title.trim(),
    score: Number(score), maxScore: Number(maxScore), updatedAt: serverTimestamp(),
  }
  if (feedback && feedback.trim()) data.feedback = feedback.trim().slice(0, 2000)
  return addDoc(collection(portalDb, 'students', studentUid, 'enrollments', enrollmentId, 'results'), data)
}

export const percent = (r) => (r.maxScore > 0 ? Math.round((r.score / r.maxScore) * 100) : null)

// ---- admin ----
export async function getAllClasses() {
  return list(await getDocs(collection(portalDb, 'classes')))
}

export async function getRegistrations() {
  const rows = list(await getDocs(collection(portalDb, 'registrations')))
  return rows.sort((a, b) => ((b.createdAt && b.createdAt.seconds) || 0) - ((a.createdAt && a.createdAt.seconds) || 0))
}

export async function addRegistration(r) {
  const data = {
    firstName: r.firstName.trim(), lastName: r.lastName.trim(), ageGroup: r.ageGroup,
    status: 'pending', createdAt: serverTimestamp(),
  }
  if (r.classId) data.classId = r.classId
  if ((r.contactEmail || '').trim()) data.contactEmail = r.contactEmail.trim()
  if ((r.contactPhone || '').trim()) data.contactPhone = r.contactPhone.trim()
  if (r.ageGroup === 'minor') data.guardian = { name: r.guardianName.trim(), email: (r.guardianEmail || '').trim(), phone: (r.guardianPhone || '').trim() }
  return addDoc(collection(portalDb, 'registrations'), data)
}

export const rejectRegistration = (id) => updateDoc(doc(portalDb, 'registrations', id), { status: 'rejected' })

// Server-side: creates the login, student record, enrollment and e-mails a one-time set-password link.
// Returns { userId, studentNumber, emailedTo, setupLink (only if no mail went out), mailProblem, validDays }.
export async function approveRegistration(registrationId) {
  const res = await httpsCallable(portalFunctions, 'approveRegistration')({ registrationId })
  return res.data
}

// ---- Cloud Functions (run in Frankfurt; the role is checked on the server) ----
const call = (name) => async (data) => (await httpsCallable(portalFunctions, name)(data || {})).data
export const createTutor = call('createTutor')
export const resetPassword = call('resetPassword')
export const setUserDisabled = call('setUserDisabled')
export const createClass = call('createClass')
export const setClassTutor = call('setClassTutor')
export const enrollStudent = call('enrollStudent')
export const completeEnrollment = call('completeEnrollment')
export const issueCertificate = call('issueCertificate')
export const saveTest = call('saveTest')
export const setTestPublished = call('setTestPublished')
export const submitTest = call('submitTest')
export const sendSetupLink = call('sendSetupLink')

// Function errors carry a readable message; anything else gets a generic one.
export const errorText = (e, fallback) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : fallback || 'Something went wrong. Please try again.')

// ---- admin reads ----
export async function getTutors() {
  return list(await getDocs(collection(portalDb, 'tutors'))).sort((a, b) => String(a.name).localeCompare(String(b.name)))
}
export async function getAllStudents() {
  return list(await getDocs(collection(portalDb, 'students'))).sort((a, b) => (a.studentNumber || 0) - (b.studentNumber || 0))
}
export const setRegistrationClass = (id, classId) => updateDoc(doc(portalDb, 'registrations', id), { classId: classId || null })

// ---- certificates ----
export async function getCertificates(studentUid) {
  return list(await getDocs(collection(portalDb, 'students', studentUid, 'certificates')))
}
export async function getCertificate(studentUid, id) {
  const snap = await getDoc(doc(portalDb, 'students', studentUid, 'certificates', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

// ---- tests ----
export async function getTestsOfClasses(classIds) {
  const rows = await Promise.all(classIds.map(async (cid) => list(await getDocs(query(collection(portalDb, 'tests'), where('classId', '==', cid))))))
  return rows.flat()
}
// Student: published tests of the classes they are active in, plus their own submissions.
export async function getStudentTests(studentUid) {
  const enrollments = await getEnrollments(studentUid)
  const classIds = [...new Set(enrollments.filter((e) => e.status === 'active' && e.classId).map((e) => e.classId))]
  const tests = (await Promise.all(classIds.map(async (cid) => list(await getDocs(query(collection(portalDb, 'tests'), where('classId', '==', cid), where('published', '==', true))))))).flat()
  const subs = list(await getDocs(query(collection(portalDb, 'submissions'), where('studentUid', '==', studentUid))))
  return { tests, submissions: subs }
}
