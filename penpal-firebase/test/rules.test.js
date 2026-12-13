// Run with: npm test   (inside penpal-firebase/). Needs Java and a one-off emulator download.
const { test, before, after, beforeEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment, assertFails, assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, setLogLevel, serverTimestamp } = require('firebase/firestore');

let env;
setLogLevel('error');

const ctx = (uid, claims) => env.authenticatedContext(uid, claims || {}).firestore();
const admin = () => ctx('adm1', { role: 'admin' });
const reviewer = () => ctx('rev1', { role: 'reviewer' });
const teacherA = () => ctx('tchA', { role: 'teacher', schoolId: 'schA' });
const teacherB = () => ctx('tchB', { role: 'teacher', schoolId: 'schB' });
const stuA1 = () => ctx('stuA1', { role: 'student', schoolId: 'schA' });
const stuA2 = () => ctx('stuA2', { role: 'student', schoolId: 'schA' });
const stuB1 = () => ctx('stuB1', { role: 'student', schoolId: 'schB' });
const member1 = () => ctx('mem1', { role: 'member' });
const member2 = () => ctx('mem2', { role: 'member' });
const noRole = () => ctx('nobody', {});
const weirdRole = () => ctx('weird', { role: 'superuser' });
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lgi-penpals',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8081 },
  });
});
after(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'users/stuA1'), { role: 'student', schoolId: 'schA', displayName: 'Ola' });
    await setDoc(doc(db, 'users/stuA2'), { role: 'student', schoolId: 'schA', displayName: 'Ada' });
    await setDoc(doc(db, 'users/stuB1'), { role: 'student', schoolId: 'schB', displayName: 'Jo' });
    await setDoc(doc(db, 'users/mem1'), { role: 'member', displayName: 'Marie' });
    await setDoc(doc(db, 'profiles/mem1'), { intro: 'Hello' });
    await setDoc(doc(db, 'schools/schA'), { name: 'School A', approved: true });
    await setDoc(doc(db, 'schools/schB'), { name: 'School B', approved: true });
    await setDoc(doc(db, 'pairings/p1'), { memberUids: ['stuA1', 'stuB1'], language: 'de', status: 'active' });
    await setDoc(doc(db, 'pairings/p3'), { memberUids: ['stuA1', 'stuB1'], schoolIds: ['schA', 'schB'], language: 'de', status: 'requested' });
    await setDoc(doc(db, 'penpalRequests/rq1'), { from: 'mem1', language: 'fr', status: 'open' });
    // l1: delivered, stuA1 -> stuB1
    await setDoc(doc(db, 'letters/l1'), { pairId: 'p1', fromUid: 'stuA1', toUid: 'stuB1', fromSchoolId: 'schA', body: 'x', status: 'delivered' });
    // l2: pending teacher review, stuA1 -> stuB1
    await setDoc(doc(db, 'letters/l2'), { pairId: 'p1', fromUid: 'stuA1', toUid: 'stuB1', fromSchoolId: 'schA', body: 'y', status: 'teacher_review' });
    // l3: waiting for LGI review, stuA1 -> stuB1
    await setDoc(doc(db, 'letters/l3'), { pairId: 'p1', fromUid: 'stuA1', toUid: 'stuB1', fromSchoolId: 'schA', body: 'z', status: 'lgi_review' });
    // l4: in transit, stuB1 -> stuA1 (not yet delivered)
    await setDoc(doc(db, 'letters/l4'), { pairId: 'p1', fromUid: 'stuB1', toUid: 'stuA1', fromSchoolId: 'schB', body: 'w', status: 'in_transit' });
    await setDoc(doc(db, 'feedback/f1'), { letterId: 'l2', studentUid: 'stuA1', teacherUid: 'tchA', comments: [] });
    await setDoc(doc(db, 'reports/r1'), { reporterUid: 'stuB1', reason: 'x', status: 'open' });
    await setDoc(doc(db, 'reviews/rv1'), { letterId: 'l3', reviewerUid: 'rev1', decision: 'approve' });
    await setDoc(doc(db, 'settings/platform'), { samplingRate: 5, paused: false });
    await setDoc(doc(db, 'auditLog/a1'), { action: 'x' });
  });
});

const R = (db, p) => getDoc(doc(db, p));

// ---- signed out / no role / unknown role ----
test('signed-out visitors read nothing', async () => {
  for (const p of ['users/stuA1', 'letters/l1', 'pairings/p1', 'schools/schA', 'settings/platform', 'reports/r1'])
    await assertFails(R(anon(), p));
});
test('signed-in account WITHOUT a role reads and writes nothing (self sign-up is harmless)', async () => {
  for (const p of ['users/nobody', 'letters/l1', 'settings/platform', 'schools/schA', 'profiles/mem1'])
    await assertFails(R(noRole(), p));
  await assertFails(setDoc(doc(noRole(), 'users/nobody'), { role: 'admin' }));
  await assertFails(setDoc(doc(noRole(), 'reports/x'), { reporterUid: 'nobody', reason: 'x', status: 'open', createdAt: serverTimestamp() }));
});
test('an unknown role value gets nothing', async () => {
  await assertFails(R(weirdRole(), 'settings/platform'));
  await assertFails(R(weirdRole(), 'users/weird'));
});

// ---- users / profiles ----
test('users: read own; teacher reads own school only; admin reads all; no client writes', async () => {
  await assertSucceeds(R(stuA1(), 'users/stuA1'));
  await assertFails(R(stuA1(), 'users/stuA2'));
  await assertSucceeds(R(teacherA(), 'users/stuA1'));
  await assertFails(R(teacherA(), 'users/stuB1'));
  await assertSucceeds(R(admin(), 'users/stuB1'));
  await assertFails(setDoc(doc(stuA1(), 'users/stuA1'), { role: 'admin' }));
  await assertFails(updateDoc(doc(stuA1(), 'users/stuA1'), { displayName: 'Hacker' }));
  await assertFails(setDoc(doc(admin(), 'users/stuA1'), { role: 'admin' }));
});
test('profiles: owner and admin only, no client writes', async () => {
  await assertSucceeds(R(member1(), 'profiles/mem1'));
  await assertFails(R(member2(), 'profiles/mem1'));
  await assertSucceeds(R(admin(), 'profiles/mem1'));
  await assertFails(setDoc(doc(member1(), 'profiles/mem1'), { intro: 'changed' }));
});

// ---- schools ----
test('schools: read own school or admin; only admin writes', async () => {
  await assertSucceeds(R(stuA1(), 'schools/schA'));
  await assertFails(R(stuA1(), 'schools/schB'));
  await assertFails(R(member1(), 'schools/schA'));
  await assertSucceeds(R(admin(), 'schools/schB'));
  await assertFails(setDoc(doc(teacherA(), 'schools/schA'), { approved: true }));
  await assertSucceeds(setDoc(doc(admin(), 'schools/schC'), { name: 'C', approved: false }));
});

// ---- pairings / requests ----
test('pairings: a head teacher reads pairings that list their school, and no others', async () => {
  await assertSucceeds(R(teacherA(), 'pairings/p3'));
  await assertFails(R(teacherA(), 'pairings/p1')); // no schoolIds on the document
  await assertFails(R(stuA2(), 'pairings/p3'));
  await assertFails(setDoc(doc(teacherA(), 'pairings/p3'), { memberUids: [] }));
});

test('pairings: only members of the pairing and admin; never written by clients', async () => {
  await assertSucceeds(R(stuA1(), 'pairings/p1'));
  await assertSucceeds(R(stuB1(), 'pairings/p1'));
  await assertFails(R(stuA2(), 'pairings/p1'));
  await assertFails(R(teacherA(), 'pairings/p1'));
  await assertSucceeds(R(admin(), 'pairings/p1'));
  await assertFails(setDoc(doc(admin(), 'pairings/p2'), { memberUids: ['mem1', 'stuA1'] }));
  await assertFails(setDoc(doc(stuA1(), 'pairings/p2'), { memberUids: ['stuA1', 'mem1'] }));
});
test('penpalRequests: only the requester and admin read; no client writes', async () => {
  await assertSucceeds(R(member1(), 'penpalRequests/rq1'));
  await assertFails(R(member2(), 'penpalRequests/rq1'));
  await assertSucceeds(R(admin(), 'penpalRequests/rq1'));
  await assertFails(setDoc(doc(member2(), 'penpalRequests/rq2'), { from: 'mem2', status: 'open' }));
});

// ---- letters ----
test('letters: sender reads own copy in every status', async () => {
  for (const id of ['l1', 'l2', 'l3']) await assertSucceeds(R(stuA1(), `letters/${id}`));
});
test('letters: recipient reads ONLY delivered letters addressed to them', async () => {
  await assertSucceeds(R(stuB1(), 'letters/l1'));
  await assertFails(R(stuB1(), 'letters/l2'));
  await assertFails(R(stuB1(), 'letters/l3'));
  await assertSucceeds(R(stuB1(), 'letters/l4')); // own sent letter
  await assertFails(R(stuA1(), 'letters/l4')); // addressed to stuA1, but still in transit
});
test('letters: another student (even the same school) cannot read', async () => {
  await assertFails(R(stuA2(), 'letters/l1'));
  await assertFails(R(stuA2(), 'letters/l2'));
  await assertFails(R(member1(), 'letters/l1'));
});
test('letters: teacher reads own school letters only', async () => {
  await assertSucceeds(R(teacherA(), 'letters/l2'));
  await assertFails(R(teacherB(), 'letters/l2'));
});
test('letters: reviewer reads only lgi_review letters; admin reads all', async () => {
  await assertSucceeds(R(reviewer(), 'letters/l3'));
  await assertFails(R(reviewer(), 'letters/l1'));
  await assertFails(R(reviewer(), 'letters/l2'));
  for (const id of ['l1', 'l2', 'l3', 'l4']) await assertSucceeds(R(admin(), `letters/${id}`));
});
test('letters: NOBODY writes from the client (letters are never edited), not even admin', async () => {
  const body = { pairId: 'p1', fromUid: 'stuA1', toUid: 'stuB1', fromSchoolId: 'schA', body: 'hi', status: 'delivered' };
  await assertFails(setDoc(doc(stuA1(), 'letters/new1'), body));
  await assertFails(setDoc(doc(admin(), 'letters/new2'), body));
  await assertFails(updateDoc(doc(stuA1(), 'letters/l2'), { body: 'rewritten' }));
  await assertFails(updateDoc(doc(teacherA(), 'letters/l2'), { status: 'delivered' }));
  await assertFails(updateDoc(doc(reviewer(), 'letters/l3'), { status: 'in_transit' }));
  await assertFails(deleteDoc(doc(admin(), 'letters/l1')));
});

// ---- drafts ----
const dr = (extra) => ({ ownerUid: 'stuA1', pairId: 'p1', body: 'Dear friend', updatedAt: serverTimestamp(), ...extra });
test('drafts: owner creates, reads, updates and deletes their own draft', async () => {
  await assertSucceeds(setDoc(doc(stuA1(), 'drafts/d1'), dr()));
  await assertSucceeds(R(stuA1(), 'drafts/d1'));
  await assertSucceeds(updateDoc(doc(stuA1(), 'drafts/d1'), { body: 'Dear friend, hello', updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(stuA1(), 'drafts/d1')));
});
test('drafts: nobody else reads or changes them, not even admin, teacher or reviewer', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'drafts/d2'), { ownerUid: 'stuA1', pairId: 'p1', body: 'private', updatedAt: new Date() });
  });
  for (const db of [stuA2(), stuB1(), teacherA(), reviewer(), admin(), anon(), noRole()]) await assertFails(R(db, 'drafts/d2'));
  await assertFails(updateDoc(doc(stuB1(), 'drafts/d2'), { body: 'x', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(stuB1(), 'drafts/d2')));
});
test('drafts: cannot be created for someone else, for a pairing you are not in, or with bad data', async () => {
  await assertFails(setDoc(doc(stuA2(), 'drafts/x1'), dr({ ownerUid: 'stuA1' }))); // spoofed owner
  await assertFails(setDoc(doc(stuA2(), 'drafts/x2'), dr({ ownerUid: 'stuA2' }))); // stuA2 is not in pairing p1
  await assertFails(setDoc(doc(stuA1(), 'drafts/x3'), dr({ pairId: 'nope' }))); // pairing does not exist
  await assertFails(setDoc(doc(stuA1(), 'drafts/x4'), dr({ body: 'x'.repeat(15001) })));
  await assertFails(setDoc(doc(stuA1(), 'drafts/x5'), dr({ extra: 1 })));
  await assertFails(setDoc(doc(stuA1(), 'drafts/x6'), dr({ updatedAt: new Date('2020-01-01') })));
  await assertFails(setDoc(doc(noRole(), 'drafts/x7'), dr({ ownerUid: 'nobody' })));
  await assertFails(setDoc(doc(reviewer(), 'drafts/x8'), dr({ ownerUid: 'rev1' })));
});
test('drafts: the owner cannot hand a draft to another owner or another pairing', async () => {
  await assertSucceeds(setDoc(doc(stuA1(), 'drafts/d3'), dr()));
  await assertFails(updateDoc(doc(stuA1(), 'drafts/d3'), { ownerUid: 'stuB1', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(stuA1(), 'drafts/d3'), { pairId: 'p9', updatedAt: serverTimestamp() }));
});

// ---- feedback ----
const fb = (extra) => ({ letterId: 'l2', studentUid: 'stuA1', teacherUid: 'tchA', comments: [], createdAt: serverTimestamp(), ...extra });
test('feedback: student and own teacher read; others do not', async () => {
  await assertSucceeds(R(stuA1(), 'feedback/f1'));
  await assertSucceeds(R(teacherA(), 'feedback/f1'));
  await assertSucceeds(R(admin(), 'feedback/f1'));
  await assertFails(R(stuA2(), 'feedback/f1'));
  await assertFails(R(stuB1(), 'feedback/f1'));
  await assertFails(R(teacherB(), 'feedback/f1'));
});
test('feedback: teacher of the letter\'s school may create; wrong school or spoofed fields fail', async () => {
  await assertSucceeds(setDoc(doc(teacherA(), 'feedback/n1'), fb()));
  await assertFails(setDoc(doc(teacherB(), 'feedback/n2'), fb({ teacherUid: 'tchB' }))); // other school's letter
  await assertFails(setDoc(doc(teacherA(), 'feedback/n3'), fb({ teacherUid: 'someoneElse' })));
  await assertFails(setDoc(doc(teacherA(), 'feedback/n4'), fb({ studentUid: 'stuB1' }))); // not the letter's author
  await assertFails(setDoc(doc(teacherA(), 'feedback/n5'), fb({ letterId: 'missing' })));
  await assertFails(setDoc(doc(teacherA(), 'feedback/n6'), fb({ extra: 'field' })));
  { const noComments = fb(); delete noComments.comments; await assertFails(setDoc(doc(teacherA(), 'feedback/n6b'), noComments)); } // comments is required
  await assertFails(setDoc(doc(teacherA(), 'feedback/n7'), fb({ createdAt: new Date('2020-01-01') })));
  await assertFails(setDoc(doc(stuA1(), 'feedback/n8'), fb({ teacherUid: 'stuA1' })));
});
test('feedback: no edits or deletes', async () => {
  await assertFails(updateDoc(doc(teacherA(), 'feedback/f1'), { note: 'edited' }));
  await assertFails(deleteDoc(doc(teacherA(), 'feedback/f1')));
  await assertFails(deleteDoc(doc(admin(), 'feedback/f1')));
});

// ---- reports ----
const rep = (extra) => ({ reporterUid: 'stuA1', reason: 'This letter asks for my address', status: 'open', createdAt: serverTimestamp(), ...extra });
test('reports: any role may file as themselves; only admin reads', async () => {
  await assertSucceeds(setDoc(doc(stuA1(), 'reports/n1'), rep()));
  await assertSucceeds(setDoc(doc(member1(), 'reports/n2'), rep({ reporterUid: 'mem1', letterId: 'l1' })));
  await assertFails(setDoc(doc(stuA1(), 'reports/n3'), rep({ reporterUid: 'stuA2' })));
  await assertFails(setDoc(doc(stuA1(), 'reports/n4'), rep({ status: 'closed' })));
  await assertFails(setDoc(doc(stuA1(), 'reports/n5'), rep({ reason: '' })));
  await assertFails(setDoc(doc(stuA1(), 'reports/n6'), rep({ reason: 'x'.repeat(2001) })));
  await assertFails(setDoc(doc(stuA1(), 'reports/n7'), rep({ admin: true })));
  await assertFails(R(stuB1(), 'reports/r1')); // even the reporter cannot read it back
  await assertFails(R(teacherA(), 'reports/r1'));
  await assertSucceeds(R(admin(), 'reports/r1'));
  await assertFails(updateDoc(doc(admin(), 'reports/r1'), { status: 'closed' }));
  await assertFails(deleteDoc(doc(admin(), 'reports/r1')));
});

// ---- reviews / settings / auditLog ----
test('reviews: reviewer and admin read; nobody writes from the client', async () => {
  await assertSucceeds(R(reviewer(), 'reviews/rv1'));
  await assertSucceeds(R(admin(), 'reviews/rv1'));
  await assertFails(R(teacherA(), 'reviews/rv1'));
  await assertFails(R(stuA1(), 'reviews/rv1'));
  await assertFails(setDoc(doc(reviewer(), 'reviews/rv2'), { letterId: 'l3', decision: 'approve' }));
  await assertFails(setDoc(doc(admin(), 'reviews/rv3'), { letterId: 'l3', decision: 'approve' }));
});
test('settings: any role reads; only admin writes', async () => {
  await assertSucceeds(R(stuA1(), 'settings/platform'));
  await assertSucceeds(R(member1(), 'settings/platform'));
  await assertFails(setDoc(doc(stuA1(), 'settings/platform'), { paused: true }));
  await assertFails(setDoc(doc(teacherA(), 'settings/platform'), { samplingRate: 1 }));
  await assertSucceeds(setDoc(doc(admin(), 'settings/platform'), { samplingRate: 5, paused: true }));
});
test('auditLog: admin reads; nobody writes', async () => {
  await assertSucceeds(R(admin(), 'auditLog/a1'));
  await assertFails(R(reviewer(), 'auditLog/a1'));
  await assertFails(R(stuA1(), 'auditLog/a1'));
  await assertFails(setDoc(doc(admin(), 'auditLog/a2'), { action: 'y' }));
});

// ---- unknown collections ----
test('unknown collections are denied for everyone, admin included', async () => {
  await assertFails(R(admin(), 'secrets/s1'));
  await assertFails(setDoc(doc(admin(), 'secrets/s1'), { a: 1 }));
  await assertFails(R(stuA1(), 'lgi-blog-posts/x')); // blog lives in the other project
});
