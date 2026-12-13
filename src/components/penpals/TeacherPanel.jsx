import React, { useCallback, useEffect, useState } from 'react'
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import LetterCard from './LetterCard'
import { S, LANGUAGES, langName } from './strings'

const ms = (t) => (t && t.toMillis ? t.toMillis() : 0)

const TeacherPanel = () => {
  const { uid, schoolId } = usePenpalAuth()
  const [letters, setLetters] = useState(null)
  const [students, setStudents] = useState([])
  const [pairings, setPairings] = useState([])
  const [feedback, setFeedback] = useState({})
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [creds, setCreds] = useState(null)
  const [form, setForm] = useState({ displayName: '', country: '', ageGroup: 'minor', lang: 'en' })

  const load = useCallback(async () => {
    try {
      const [ls, us, ps] = await Promise.all([
        getDocs(query(collection(penpalDb, 'letters'), where('fromSchoolId', '==', schoolId))),
        getDocs(query(collection(penpalDb, 'users'), where('schoolId', '==', schoolId))),
        getDocs(query(collection(penpalDb, 'pairings'), where('schoolIds', 'array-contains', schoolId)))
      ])
      setPairings(ps.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLetters(ls.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.sentAt) - ms(a.sentAt)))
      setStudents(us.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => u.role === 'student'))
    } catch (e) { setError(S.error); setLetters([]) }
  }, [schoolId])
  useEffect(() => { load() }, [load])

  const act = async (fn) => {
    setBusy(true); setError(''); setMsg('')
    try { await fn(); await load() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }
  const decide = (letter, decision, reason) => act(async () => {
    await callFn('teacherReview', { letterId: letter.id, decision, reason })
    setMsg(S.staff.approvedMsg)
  })
  const saveFeedback = (letter) => act(async () => {
    const comments = String(feedback[letter.id] || '').split('\n').map((l) => l.trim()).filter(Boolean)
    if (comments.length === 0) return
    await addDoc(collection(penpalDb, 'feedback'), { letterId: letter.id, studentUid: letter.fromUid, teacherUid: uid, comments, createdAt: serverTimestamp() })
    setFeedback({ ...feedback, [letter.id]: '' })
    setMsg(S.staff.feedbackSaved)
  })
  const createStudent = (e) => {
    e.preventDefault()
    act(async () => {
      const r = await callFn('createStudent', { schoolId, displayName: form.displayName, country: form.country, ageGroup: form.ageGroup, languagesLearning: [form.lang] })
      setCreds({ username: r.username, password: r.password })
      setForm({ ...form, displayName: '' })
    })
  }
  const resetPw = (studentUid) => act(async () => {
    const r = await callFn('resetStudentPassword', { studentUid })
    const st = students.find((x) => x.uid === studentUid)
    setCreds({ username: (st && st.username) || '', password: r.password })
  })
  const answer = (pairId, studentUid, accept) => act(async () => {
    await callFn('respondToPairing', { pairId, accept, forUid: studentUid })
    setMsg(S.staff.approvedMsg)
  })
  const askFor = (studentUid, language) => act(async () => {
    await callFn('requestPenpal', { language, forUid: studentUid })
    setMsg(S.find.waitingNote)
  })

  if (!letters) return <p className="pp-center">{S.loading}</p>
  const waiting = letters.filter((l) => l.status === 'teacher_review')
  const nameOf = (u) => (students.find((s) => s.uid === u) || {}).displayName || ''

  return (
    <section>
      <h1>{S.staff.teacherTitle}</h1>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {msg && <div role="status" className="pp-alert pp-alert-ok">{msg}</div>}
      {creds && (
        <div className="pp-alert pp-alert-info" role="status">
          <strong>{S.staff.credsTitle}</strong><br />
          {S.staff.username}: <code>{creds.username}</code><br />
          {S.staff.password}: <code>{creds.password}</code>
        </div>
      )}
      {(() => {
        // Matches waiting for the head teacher to answer for a child of this school.
        const open = []
        pairings.filter((p) => p.status === 'requested').forEach((p) => {
          students.filter((st) => st.ageGroup === 'minor' && (p.memberUids || []).includes(st.uid) && !(p.acceptedBy || []).includes(st.uid))
            .forEach((st) => open.push({ p, st }))
        })
        if (open.length === 0) return null
        return (
          <>
            <h2>{S.staff.matchesTitle}</h2>
            {open.map(({ p, st }) => (
              <div key={p.id + st.uid} className="pp-card pp-slim">
                <strong>{st.displayName}</strong> · {langName(p.language)}
                <p className="pp-soft pp-small">{S.staff.matchHint}</p>
                <div className="pp-actions">
                  <button type="button" className="pp-btn" disabled={busy} onClick={() => answer(p.id, st.uid, true)}>{S.pairing.accept}</button>
                  <button type="button" className="pp-btn pp-btn-outline" disabled={busy} onClick={() => answer(p.id, st.uid, false)}>{S.pairing.decline}</button>
                </div>
              </div>
            ))}
          </>
        )
      })()}

      <h2>{S.staff.waitingLetters}</h2>
      {waiting.length === 0 && <p className="pp-soft">{S.staff.noWaiting}</p>}
      {waiting.map((l) => (
        <LetterCard key={l.id} letter={l} busy={busy}
          onApprove={(x) => decide(x, 'approve')} onReject={(x, r) => decide(x, 'reject', r)}
          note={nameOf(l.fromUid)}
          extra={(
            <div className="pp-field">
              <label htmlFor={`f-${l.id}`}>{S.staff.feedbackTitle}</label>
              <textarea id={`f-${l.id}`} rows={3} value={feedback[l.id] || ''} onChange={(e) => setFeedback({ ...feedback, [l.id]: e.target.value })} />
              <small>{S.staff.feedbackHint}</small>
              <button type="button" className="pp-btn pp-btn-outline" disabled={busy} onClick={() => saveFeedback(l)}>{S.staff.saveFeedback}</button>
            </div>
          )} />
      ))}

      <h2>{S.staff.students}</h2>
      {students.length === 0 && <p className="pp-soft">{S.staff.noStudents}</p>}
      {students.map((u) => (
        <div key={u.uid} className="pp-card pp-slim">
          <strong>{u.displayName}</strong> <span className="pp-soft">{u.username || ''} {u.ageGroup === 'minor' ? '· child' : ''}</span>
          <div className="pp-actions">
            <button type="button" className="pp-link-btn" disabled={busy} onClick={() => resetPw(u.uid)}>{S.staff.resetPw}</button>
            {u.ageGroup === 'minor' && (
              <select aria-label={S.staff.askFor} defaultValue="" onChange={(e) => { if (e.target.value) askFor(u.uid, e.target.value); e.target.value = '' }}>
                <option value="">{S.staff.askFor}...</option>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            )}
          </div>
        </div>
      ))}

      <h2>{S.staff.newStudent}</h2>
      <form className="pp-card" onSubmit={createStudent}>
        <div className="pp-field"><label htmlFor="ns-n">{S.staff.studentName}</label><input id="ns-n" required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
        <div className="pp-field"><label htmlFor="ns-c">{S.staff.country}</label><input id="ns-c" required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
        <div className="pp-field"><label htmlFor="ns-a">{S.staff.age}</label>
          <select id="ns-a" value={form.ageGroup} onChange={(e) => setForm({ ...form, ageGroup: e.target.value })}><option value="minor">{S.staff.minor}</option><option value="adult">{S.staff.adult}</option></select></div>
        <div className="pp-field"><label htmlFor="ns-l">{S.staff.learning}</label>
          <select id="ns-l" value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{langName(l.code)}</option>)}</select></div>
        <button type="submit" className="pp-btn" disabled={busy}>{S.staff.createStudent}</button>
      </form>

      <h2>{S.staff.allLetters}</h2>
      {letters.filter((l) => l.status !== 'teacher_review').map((l) => (
        <div key={l.id} className="pp-card pp-slim">{nameOf(l.fromUid)} · {langName(l.language)} · <span className="pp-status">{S.status[l.status] || l.status}</span></div>
      ))}
    </section>
  )
}

export default TeacherPanel
