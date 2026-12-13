import React, { useEffect, useState } from 'react'
import TestManager from './TestManager'
import { getTutorClasses, getTutorStudents, getEnrollments, getResults, addManualResult, percent } from './portalData'

// Tutor view. Students are shown by first name and number only (display rule).
const MarkForm = ({ studentUid, enrollment, tutorUid, onSaved }) => {
  const [f, setF] = useState({ title: '', score: '', maxScore: '', feedback: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    const s = Number(f.score), m = Number(f.maxScore)
    if (!f.title.trim() || !(m > 0) || !(s >= 0) || s > m) { setErr('Enter a title, a maximum above 0, and a score between 0 and the maximum.'); return }
    setBusy(true)
    try {
      await addManualResult(studentUid, enrollment.id, tutorUid, f)
      setF({ title: '', score: '', maxScore: '', feedback: '' })
      onSaved()
    } catch (x) { setErr('Could not save the mark. Please try again.') }
    setBusy(false)
  }

  const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '10px 0 20px' }}>
      <input style={{ ...box, flex: '2 1 180px' }} placeholder="Task title" value={f.title} onChange={set('title')} maxLength={120} />
      <input style={{ ...box, width: '80px' }} type="number" min="0" step="any" placeholder="Score" value={f.score} onChange={set('score')} />
      <input style={{ ...box, width: '80px' }} type="number" min="1" step="any" placeholder="Max" value={f.maxScore} onChange={set('maxScore')} />
      <input style={{ ...box, flex: '3 1 240px' }} placeholder="Feedback (optional)" value={f.feedback} onChange={set('feedback')} maxLength={2000} />
      <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy}>{busy ? 'SAVING...' : 'SAVE MARK'}</button>
      {err && <p style={{ color: '#be3526', width: '100%' }}>{err}</p>}
    </form>
  )
}

const StudentDetail = ({ student, tutorUid, onBack }) => {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [n, setN] = useState(0)

  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        const enr = await getEnrollments(student.id, tutorUid)
        const full = await Promise.all(enr.map(async (e) => ({ ...e, results: await getResults(student.id, e.id) })))
        if (!off) setRows(full)
      } catch (e) { if (!off) setError('Could not load this student.') }
    })()
    return () => { off = true }
  }, [student.id, tutorUid, n])

  return (
    <div>
      <button className="sidebar-btn" style={{ width: 'auto' }} onClick={onBack}>&larr; Back to students</button>
      <h2>{student.firstName} <span style={{ color: '#777', fontSize: '16px' }}>#{student.studentNumber}</span></h2>
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!rows && !error && <p>Loading...</p>}
      {rows && rows.length === 0 && <p style={{ color: '#666' }}>No enrollments with you.</p>}
      {rows && rows.map((e) => (
        <div key={e.id} style={{ marginBottom: '30px' }}>
          <h4>{e.language} {e.level} <span className={`status-badge ${e.status === 'completed' ? 'passed' : ''}`}>{e.status}</span></h4>
          {e.results.length > 0 && (
            <table className="dash-table">
              <thead><tr><th>Task</th><th>Score</th><th>Feedback</th></tr></thead>
              <tbody>
                {e.results.map((r) => (
                  <tr key={r.id}><td>{r.title}</td><td style={{ fontWeight: 'bold' }}>{r.score}/{r.maxScore} ({percent(r)}%)</td><td>{r.feedback || ''}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          {e.status === 'active' && <MarkForm studentUid={student.id} enrollment={e} tutorUid={tutorUid} onSaved={() => setN(n + 1)} />}
        </div>
      ))}
    </div>
  )
}

const TutorPanels = ({ tab, uid }) => {
  const [classes, setClasses] = useState(null)
  const [students, setStudents] = useState(null)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        const [c, s] = await Promise.all([getTutorClasses(uid), getTutorStudents(uid)])
        if (!off) { setClasses(c); setStudents(s) }
      } catch (e) { if (!off) setError('Your classes could not be loaded. Please try again later or contact LGI.') }
    })()
    return () => { off = true }
  }, [uid])

  if (error) return <p style={{ color: '#be3526' }}>{error}</p>
  if (!classes || !students) return <p>Loading...</p>

  if (tab === 'tests') return <TestManager classes={classes} />

  if (tab === 'classes') {
    return (
      <div>
        <h2>My Classes</h2>
        {classes.length === 0 && <p style={{ color: '#666' }}>No classes assigned to you yet.</p>}
        {classes.length > 0 && (
          <table className="dash-table">
            <thead><tr><th>Language</th><th>Level</th><th>Term</th></tr></thead>
            <tbody>{classes.map((c) => <tr key={c.id}><td>{c.language}</td><td>{c.level}</td><td>{c.term || ''}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    )
  }

  if (selected) return <StudentDetail student={selected} tutorUid={uid} onBack={() => setSelected(null)} />
  return (
    <div>
      <h2>My Students</h2>
      {students.length === 0 && <p style={{ color: '#666' }}>No students in your classes yet.</p>}
      {students.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Student</th><th>Number</th><th></th></tr></thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id}>
                <td>{s.firstName}</td><td>#{s.studentNumber}</td>
                <td><button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px' }} onClick={() => setSelected(s)}>Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default TutorPanels
