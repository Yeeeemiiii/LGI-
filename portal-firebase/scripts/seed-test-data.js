// Creates TEST data in lgi-portal so the dashboards have something real to show:
// one test student (account + profile), two classes (A1 completed, A2 active), enrollments, results.
// Needs: the tutor test.tutor to exist (npm run create-user -- test.tutor tutor) and
//        GOOGLE_APPLICATION_CREDENTIALS pointing at the service-account key (kept outside the repo).
// Safe to run twice (fixed document IDs). Everything is marked isTest: true.
const admin = require('firebase-admin');
const crypto = require('node:crypto');

const DOMAIN = 'portal.lgimpact.org';
const TUTOR_ID = 'test.tutor';
const STUDENT_NUMBER = 9001;                       // far above real numbers, never issued
const STUDENT_ID = 'test.student.' + STUDENT_NUMBER;

const pw = () => { const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from(crypto.randomBytes(14), (b) => c[b % c.length]).join(''); };

(async () => {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error('Set GOOGLE_APPLICATION_CREDENTIALS first.'); process.exit(1); }
  admin.initializeApp({ projectId: 'lgi-portal' });
  const auth = admin.auth();
  const db = admin.firestore();

  let tutor;
  try { tutor = await auth.getUserByEmail(TUTOR_ID + '@' + DOMAIN); }
  catch (e) { console.error('Tutor ' + TUTOR_ID + ' not found. Create it first: npm run create-user -- test.tutor tutor'); process.exit(1); }

  let student, newPassword = null;
  try { student = await auth.getUserByEmail(STUDENT_ID + '@' + DOMAIN); }
  catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    newPassword = pw();
    student = await auth.createUser({ email: STUDENT_ID + '@' + DOMAIN, password: newPassword, displayName: STUDENT_ID });
  }
  await auth.setCustomUserClaims(student.uid, { role: 'student' });

  const S = student.uid, T = tutor.uid;
  const ts = admin.firestore.FieldValue.serverTimestamp();

  await db.doc('students/' + S).set({
    firstName: 'Test', lastName: 'Student', studentNumber: STUDENT_NUMBER, username: STUDENT_ID,
    status: 'active', ageGroup: 'adult', tutorUids: [T], isTest: true, createdAt: ts,
  });
  await db.doc('classes/test-a1').set({ language: 'German', level: 'A1', tutorUid: T, term: '2026-spring', isTest: true });
  await db.doc('classes/test-a2').set({ language: 'German', level: 'A2', tutorUid: T, term: '2026-autumn', isTest: true });
  await db.doc('classes/test-a1/members/' + S).set({ active: false });   // level completed
  await db.doc('classes/test-a2/members/' + S).set({ active: true });

  await db.doc('students/' + S + '/enrollments/e-a1').set({ language: 'German', level: 'A1', classId: 'test-a1', tutorUid: T, status: 'completed', startDate: '2026-02-01', endDate: '2026-06-18', isTest: true });
  await db.doc('students/' + S + '/enrollments/e-a2').set({ language: 'German', level: 'A2', classId: 'test-a2', tutorUid: T, status: 'active', startDate: '2026-09-01', isTest: true });

  await db.doc('students/' + S + '/enrollments/e-a1/results/r1').set({ source: 'auto', title: 'A1 Multiple-choice test', score: 43, maxScore: 50, updatedAt: ts });
  await db.doc('students/' + S + '/enrollments/e-a1/results/r2').set({ source: 'manual', markedBy: T, title: 'A1 Oral exam', score: 46, maxScore: 50, feedback: 'Clear pronunciation. Practise the endings of the dative case.', updatedAt: ts });
  await db.doc('students/' + S + '/enrollments/e-a2/results/r3').set({ source: 'manual', markedBy: T, title: 'A2 Written task 1', score: 17, maxScore: 20, feedback: 'Good structure.', updatedAt: ts });

  console.log('\nTest data ready.');
  console.log('  Student ID: ' + STUDENT_ID + (newPassword ? '\n  Password  : ' + newPassword + '   (shown once)' : '   (already existed, password unchanged)'));
  console.log('  Tutor     : ' + TUTOR_ID + ' (teaches both test classes)\n');
})().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
