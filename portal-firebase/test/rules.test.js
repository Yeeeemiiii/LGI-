// Run with: npm test   (inside portal-firebase/). Needs Java and a one-off emulator download.
const { test, before, after, beforeEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment, assertFails, assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, setLogLevel, serverTimestamp, collection, query, where, getDocs } = require('firebase/firestore');

let env;
setLogLevel('error');

// Test users. Claims are what the real custom claims would look like.
const ctx = (uid, role) => env.authenticatedContext(uid, role ? { role } : {}).firestore();
const admin = () => ctx('adm1', 'admin');
const tutorA = () => ctx('tutA', 'tutor');
const tutorB = () => ctx('tutB', 'tutor');
const stu1 = () => ctx('stu1', 'student');
const stu2 = () => ctx('stu2', 'student');
const noRole = () => ctx('nobody', null);
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lgi-portal',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    // stu1: German A1 (completed, tutor B) then A2 (active, tutor A). Same account.
    await setDoc(doc(db, 'students/stu1'), { firstName: 'Ola', lastName: 'Ade', studentNumber: 1, tutorUids: ['tutA', 'tutB'] });
    await setDoc(doc(db, 'students/stu2'), { firstName: 'Jo', lastName: 'Mueller', studentNumber: 2, tutorUids: ['tutB'] });
    await setDoc(doc(db, 'students/stu1/enrollments/e1'), { level: 'A1', tutorUid: 'tutB', status: 'completed', classId: 'c1' });
    await setDoc(doc(db, 'students/stu1/enrollments/e2'), { level: 'A2', tutorUid: 'tutA', status: 'active', classId: 'c2' });
    await setDoc(doc(db, 'students/stu2/enrollments/e3'), { level: 'A1', tutorUid: 'tutB', status: 'active', classId: 'c1' });
    await setDoc(doc(db, 'students/stu1/enrollments/e1/results/r1'), { source: 'auto', score: 8, maxScore: 10 });
    await setDoc(doc(db, 'students/stu1/enrollments/e2/results/r2'), { source: 'manual', markedBy: 'tutA', score: 5, maxScore: 10 });
    await setDoc(doc(db, 'studentPrivate/stu1'), { guardian: { name: 'Parent', email: 'p@example.com' } });
    await setDoc(doc(db, 'classes/c1'), { tutorUid: 'tutB' });
    await setDoc(doc(db, 'classes/c2'), { tutorUid: 'tutA' });
    await setDoc(doc(db, 'classes/c1/members/stu1'), { active: false });
    await setDoc(doc(db, 'classes/c1/members/stu2'), { active: true });
    await setDoc(doc(db, 'classes/c2/members/stu1'), { active: true });
    await setDoc(doc(db, 'tests/t1'), { classId: 'c1', published: true, questions: [] });
    await setDoc(doc(db, 'tests/t2'), { classId: 'c2', published: true, questions: [] });
    await setDoc(doc(db, 'tests/t3'), { classId: 'c2', published: false, questions: [] });
    await setDoc(doc(db, 'testKeys/t1'), { answers: ['a'] });
    await setDoc(doc(db, 'submissions/s1'), { studentUid: 'stu1', testId: 't2', classId: 'c2', answers: {} });
    await setDoc(doc(db, 'registrations/reg1'), { status: 'pending' });
    await setDoc(doc(db, 'students/stu1/certificates/e1'), { certNo: 'LGI-2026-000001', firstName: 'Ola', lastName: 'Ade' });
    await setDoc(doc(db, 'tutors/tutA'), { userId: 'tutor.a', name: 'Tutor A', status: 'active' });
    await setDoc(doc(db, 'counters/students'), { last: 2 });
  });
});

const R = (db, p) => getDoc(doc(db, p));

// ---- signed out / no role ----
test('signed-out visitors read nothing', async () => {
  for (const p of ['students/stu1', 'classes/c1', 'tests/t1', 'registrations/reg1', 'students/stu1/enrollments/e1'])
    await assertFails(R(anon(), p));
});
test('signed-in account WITHOUT a role reads nothing', async () => {
  for (const p of ['students/stu1', 'classes/c1', 'tests/t1', 'students/nobody'])
    await assertFails(R(noRole(), p));
});

// ---- student: own data only ----
test('student reads own profile, not another student', async () => {
  await assertSucceeds(R(stu1(), 'students/stu1'));
  await assertFails(R(stu1(), 'students/stu2'));
});
test('student reads ALL own enrollments incl. completed earlier level', async () => {
  await assertSucceeds(R(stu1(), 'students/stu1/enrollments/e1'));
  await assertSucceeds(R(stu1(), 'students/stu1/enrollments/e2'));
  await assertFails(R(stu1(), 'students/stu2/enrollments/e3'));
});
test('student reads own results across levels, not others', async () => {
  await assertSucceeds(R(stu1(), 'students/stu1/enrollments/e1/results/r1'));
  await assertSucceeds(R(stu1(), 'students/stu1/enrollments/e2/results/r2'));
  await assertFails(R(stu2(), 'students/stu1/enrollments/e1/results/r1'));
});
test('student cannot write profile, enrollment or results (no self-grading)', async () => {
  await assertFails(setDoc(doc(stu1(), 'students/stu1'), { firstName: 'Hacker' }));
  await assertFails(setDoc(doc(stu1(), 'students/stu1/enrollments/e9'), { level: 'C2', tutorUid: 'stu1' }));
  await assertFails(setDoc(doc(stu1(), 'students/stu1/enrollments/e2/results/r9'),
    { source: 'manual', markedBy: 'stu1', score: 10, maxScore: 10 }));
  await assertFails(setDoc(doc(stu1(), 'students/stu1/enrollments/e2/results/r2'), { source: 'manual', markedBy: 'stu1', score: 10, maxScore: 10 }));
});
test('student cannot read guardian contact, classes list, counters, answer keys, registrations', async () => {
  for (const p of ['studentPrivate/stu1', 'classes/c2', 'counters/students', 'testKeys/t1', 'registrations/reg1'])
    await assertFails(R(stu1(), p));
});

// ---- tests and submissions ----
test('student reads published tests only of classes they belong to', async () => {
  await assertSucceeds(R(stu1(), 'tests/t2'));      // member of c2, published
  await assertFails(R(stu1(), 'tests/t3'));         // not published
  await assertFails(R(stu2(), 'tests/t2'));         // not a member of c2
  await assertFails(R(stu1(), 'tests/t1'));         // completed class (member inactive)
});
test('nobody can create a submission from a browser (the submitTest function does it)', async () => {
  const ok = { studentUid: 'stu1', testId: 't2', classId: 'c2', answers: { q1: 'a' }, submittedAt: serverTimestamp() };
  await assertFails(setDoc(doc(stu1(), 'submissions/new1'), ok));
  await assertFails(setDoc(doc(admin(), 'submissions/new2'), ok));
  await assertFails(setDoc(doc(tutorA(), 'submissions/new3'), ok));
});
test('student cannot edit a submission, and reads only own', async () => {
  await assertFails(setDoc(doc(stu1(), 'submissions/s1'), { studentUid: 'stu1', answers: { q1: 'z' } }));
  await assertSucceeds(R(stu1(), 'submissions/s1'));
  await assertFails(R(stu2(), 'submissions/s1'));
});

// ---- tutor: only own classes/students ----
test('tutor reads only students in their classes', async () => {
  await assertSucceeds(R(tutorA(), 'students/stu1'));
  await assertFails(R(tutorA(), 'students/stu2'));
  await assertSucceeds(R(tutorB(), 'students/stu2'));
});
test('tutor reads only enrollments they teach', async () => {
  await assertSucceeds(R(tutorA(), 'students/stu1/enrollments/e2'));
  await assertFails(R(tutorA(), 'students/stu1/enrollments/e1'));   // earlier level, other tutor
});
test('tutor reads results only of their own enrollments', async () => {
  await assertSucceeds(R(tutorA(), 'students/stu1/enrollments/e2/results/r2'));
  await assertFails(R(tutorA(), 'students/stu1/enrollments/e1/results/r1'));
});
test('tutor marks own enrollment, validated; cannot mark others or exceed max', async () => {
  const mark = { source: 'manual', markedBy: 'tutA', title: 'Essay', score: 7, maxScore: 10, feedback: 'Good', updatedAt: 1 };
  await assertSucceeds(setDoc(doc(tutorA(), 'students/stu1/enrollments/e2/results/new1'), mark));
  await assertFails(setDoc(doc(tutorA(), 'students/stu1/enrollments/e1/results/new2'), mark));              // not their enrollment
  await assertFails(setDoc(doc(tutorA(), 'students/stu1/enrollments/e2/results/new3'), { ...mark, score: 11 }));
  await assertFails(setDoc(doc(tutorA(), 'students/stu1/enrollments/e2/results/new4'), { ...mark, source: 'auto' }));
  await assertFails(setDoc(doc(tutorA(), 'students/stu1/enrollments/e2/results/new5'), { ...mark, markedBy: 'tutB' }));
  await assertFails(setDoc(doc(tutorA(), 'students/stu1/enrollments/e2/results/new6'), { ...mark, extra: 1 }));
  await assertFails(setDoc(doc(tutorB(), 'students/stu1/enrollments/e2/results/new7'), { ...mark, markedBy: 'tutB' }));
});
test('tutor cannot overwrite an auto-marked result', async () => {
  await assertFails(setDoc(doc(tutorB(), 'students/stu1/enrollments/e1/results/r1'),
    { source: 'manual', markedBy: 'tutB', score: 10, maxScore: 10 }));
});
test('tutor cannot write profiles, classes, keys, counters; no guardian contact', async () => {
  await assertFails(setDoc(doc(tutorA(), 'students/stu1'), { firstName: 'x' }));
  await assertFails(setDoc(doc(tutorA(), 'classes/c2'), { tutorUid: 'tutA', x: 1 }));
  for (const p of ['studentPrivate/stu1', 'testKeys/t1', 'counters/students', 'registrations/reg1']) await assertFails(R(tutorA(), p));
});
test('tutor reads own class and its tests, not another tutor\'s', async () => {
  await assertSucceeds(R(tutorA(), 'classes/c2'));
  await assertFails(R(tutorA(), 'classes/c1'));
  await assertSucceeds(R(tutorA(), 'tests/t3'));
  await assertFails(R(tutorA(), 'tests/t1'));
});

// ---- admin ----
test('admin reads everything the portal needs, but never answer keys or counters via client', async () => {
  for (const p of ['students/stu1', 'students/stu1/enrollments/e1', 'students/stu1/enrollments/e1/results/r1', 'studentPrivate/stu1', 'classes/c1', 'tests/t1', 'registrations/reg1', 'submissions/s1'])
    await assertSucceeds(R(admin(), p));
  for (const p of ['testKeys/t1', 'counters/students']) await assertFails(R(admin(), p));
});
test('admin can manage classes, tests, registrations; not students directly', async () => {
  await assertSucceeds(setDoc(doc(admin(), 'classes/c9'), { tutorUid: 'tutA' }));
  await assertSucceeds(setDoc(doc(admin(), 'registrations/reg1'), { status: 'approved' }));
  await assertFails(setDoc(doc(admin(), 'students/stu9'), { firstName: 'x' }));
});

// ---- a forged role in the document is not a claim ----
test('role must come from the token, not from data', async () => {
  await assertFails(setDoc(doc(noRole(), 'registrations/reg2'), { status: 'approved', role: 'admin' }));
});

// ---- certificates and tutors list ----
test('certificates: own student and admin read; others and all writes refused', async () => {
  await assertSucceeds(R(stu1(), 'students/stu1/certificates/e1'));
  await assertSucceeds(R(admin(), 'students/stu1/certificates/e1'));
  await assertFails(R(stu2(), 'students/stu1/certificates/e1'));
  await assertFails(R(tutorB(), 'students/stu1/certificates/e1'));
  await assertFails(setDoc(doc(stu1(), 'students/stu1/certificates/e9'), { certNo: 'FAKE' }));
  await assertFails(setDoc(doc(admin(), 'students/stu1/certificates/e9'), { certNo: 'FAKE' }));
});
test('tutors list: admin reads, nobody writes from a browser', async () => {
  await assertSucceeds(R(admin(), 'tutors/tutA'));
  await assertFails(R(tutorA(), 'tutors/tutA'));
  await assertFails(R(stu1(), 'tutors/tutA'));
  await assertFails(setDoc(doc(admin(), 'tutors/tutX'), { name: 'x' }));
});

// ---- the queries the dashboards really run ----
test('tutor query: own students (array-contains) and own enrollments work, a foreign tutorUid does not', async () => {
  await assertSucceeds(getDocs(query(collection(tutorA(), 'students'), where('tutorUids', 'array-contains', 'tutA'))));
  await assertFails(getDocs(query(collection(tutorA(), 'students'), where('tutorUids', 'array-contains', 'tutB'))));
  await assertSucceeds(getDocs(query(collection(tutorA(), 'students/stu1/enrollments'), where('tutorUid', '==', 'tutA'))));
  await assertFails(getDocs(query(collection(tutorA(), 'students/stu1/enrollments'), where('tutorUid', '==', 'tutB'))));
  await assertFails(getDocs(collection(tutorA(), 'students')));   // no unfiltered list
});
test('student query: published tests of an active class work; completed or foreign class does not', async () => {
  await assertSucceeds(getDocs(query(collection(stu1(), 'tests'), where('classId', '==', 'c2'), where('published', '==', true))));
  await assertFails(getDocs(query(collection(stu1(), 'tests'), where('classId', '==', 'c1'), where('published', '==', true))));
  await assertFails(getDocs(query(collection(stu2(), 'tests'), where('classId', '==', 'c2'), where('published', '==', true))));
});
test('tutor query: tests of own class work, of another tutor\'s class do not', async () => {
  await assertSucceeds(getDocs(query(collection(tutorA(), 'tests'), where('classId', '==', 'c2'))));
  await assertFails(getDocs(query(collection(tutorA(), 'tests'), where('classId', '==', 'c1'))));
});

test('password setup links: nobody can read or write them from a browser, not even admins', async () => {
  await assertFails(R(admin(), 'passwordSetups/abc'));
  await assertFails(R(stu1(), 'passwordSetups/abc'));
  await assertFails(R(anon(), 'passwordSetups/abc'));
  await assertFails(setDoc(doc(admin(), 'passwordSetups/abc'), { uid: 'stu1', used: false }));
  await assertFails(setDoc(doc(anon(), 'passwordSetups/abc'), { uid: 'stu1', used: false }));
});
