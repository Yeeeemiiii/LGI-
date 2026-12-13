import React, { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  getAllStudents, getAllClasses, getEnrollments, getCertificates, enrollStudent, completeEnrollment,
  issueCertificate, resetPassword, sendSetupLink, setUserDisabled, errorText,
} from './portalData'
import Credentials from './Credentials'
import AccessNotice from './AccessNotice'

const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
const smallBtn = { width: 'auto', padding: '6px 12px', display: 'inline-block' }

// One student: levels (enrollments), moving up a level, certificates, account actions.
const StudentDetail = ({ student, classes, onBack, onChanged }) => {
  const [rows, setRows] = useState(null)
  const [certs, setCerts] = useState({})
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [creds, setCreds] = useState(null)
  const [classId, setClassId] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const [e, c] = await Promise.all([getEnrollments(student.id), getCertificates(student.id)])
      setRows(e); setCerts(Object.fromEntries(c.map((x) => [x.id, x]))); setError('')
    } catch (x) { setError('Could not load this student.') }
  }, [student.id])
  useEffect(() => { load() }, [load])

  const clsName = (id) => { const c = classes.find((x) => x.id === id); return c ? `${c.language} ${c.level}${c.term ? ' (' + c.term + ')' : ''}` : '' }
  const activeClassIds = (rows || []).filter((e) => e.status === 'active').map((e) => e.classId)

  const run = async (key, fn, okText) => {
    setBusy(key); setError(''); setNote('')
    try { await fn(); if (okText) setNote(okText); await load(); onChanged() } catch (x) { setError(errorText(x)) }
    setBusy('')
  }

  const complete = (e) => {
    if (!window.confirm('Mark ' + e.language + ' ' + e.level + ' as completed for ' + student.firstName + '? The student keeps access to its marks.')) return
    run(e.id, () => completeEnrollment({ studentUid: student.id, enrollmentId: e.id }), 'Level completed.')
  }
  const enrol = () => { if (classId) run('enrol', () => enrollStudent({ studentUid: student.id, classId }), 'Enrolled in the class.').then(() => setClassId('')) }
  const certify = (e) => run('cert' + e.id, () => issueCertificate({ studentUid: student.id, enrollmentId: e.id }), 'Certificate issued.')
  const reset = async () => {
    if (!window.confirm('Reset the password of ' + student.username + '? The old password stops working.')) return
    setBusy('reset'); setError('')
    try { setCreds({ ...(await resetPassword({ userId: student.username })), title: 'Password reset.', minor: student.ageGroup === 'minor' }) } catch (x) { setError(errorText(x)) }
    setBusy('')
  }
  const invite = async () => {
    const typed = window.prompt('Send the set-password link to which e-mail address?\nLeave empty to use the address saved with the registration.', '')
    if (typed === null) return
    setBusy('invite'); setError('')
    try { setCreds({ ...(await sendSetupLink({ userId: student.username, email: typed.trim() })), title: 'Link created.', minor: student.ageGroup === 'minor', kind: 'access' }) } catch (x) { setError(errorText(x)) }
    setBusy('')
  }
  const toggle = () => {
    const disable = student.status !== 'disabled'
    if (!window.confirm((disable ? 'Disable ' : 'Enable ') + student.username + '?')) return
    run('toggle', () => setUserDisabled({ userId: student.username, disabled: disable }), disable ? 'Account disabled.' : 'Account enabled.')
  }

  return (
    <div>
      <button className="sidebar-btn" style={{ width: 'auto' }} onClick={onBack}>&larr; Back to students</button>
      <h2>{student.firstName} {student.lastName} <span style={{ color: '#777', fontSize: '16px' }}>#{student.studentNumber}</span></h2>
      <p style={{ color: '#666' }}>{student.username} · {student.ageGroup === 'minor' ? 'Under 18' : 'Adult'} · <span className={`status-badge ${student.status === 'disabled' ? '' : 'passed'}`}>{student.status || 'active'}</span></p>
      {creds && (creds.kind === 'access' ? <AccessNotice info={creds} onClose={() => setCreds(null)} /> : <Credentials info={creds} onClose={() => setCreds(null)} />)}
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {note && <p style={{ color: '#1ba415' }}>{note}</p>}

      <h4 style={{ margin: '15px 0 8px' }}>Levels</h4>
      {!rows && !error && <p>Loading...</p>}
      {rows && rows.length === 0 && <p style={{ color: '#666' }}>No levels yet. Enrol the student in a class below.</p>}
      {rows && rows.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Level</th><th>Class</th><th>Started</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{e.language} {e.level}</td><td>{clsName(e.classId)}</td><td>{e.startDate || ''}{e.endDate ? ' to ' + e.endDate : ''}</td>
                <td><span className={`status-badge ${e.status === 'completed' ? 'passed' : ''}`}>{e.status}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {e.status === 'active' && <button className="sidebar-btn" style={smallBtn} disabled={busy === e.id} onClick={() => complete(e)}>Complete level</button>}
                  {e.status === 'completed' && !certs[e.id] && <button className="sidebar-btn" style={smallBtn} disabled={busy === 'cert' + e.id} onClick={() => certify(e)}>Issue certificate</button>}
                  {e.status === 'completed' && certs[e.id] && <Link to={`/certificate/${student.id}/${e.id}`} target="_blank">Certificate {certs[e.id].certNo}</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h4 style={{ margin: '20px 0 8px' }}>Move up or add a class</h4>
      <p style={{ color: '#666', fontSize: '13px' }}>The same account is used for every level. Complete the old level first if the student has finished it.</p>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '8px 0 20px' }}>
        <select style={box} value={classId} onChange={(e) => setClassId(e.target.value)}>
          <option value="">Choose a class...</option>
          {classes.filter((c) => !activeClassIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{clsName(c.id)}</option>)}
        </select>
        <button className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={!classId || busy === 'enrol'} onClick={enrol}>ENROL</button>
      </div>

      <h4 style={{ margin: '20px 0 8px' }}>Account</h4>
      <button className="sidebar-btn" style={smallBtn} disabled={busy === 'invite'} onClick={invite}>E-mail a set-password link</button>{' '}
      <button className="sidebar-btn" style={smallBtn} disabled={busy === 'reset'} onClick={reset}>Reset password (show once)</button>{' '}
      <button className="sidebar-btn" style={{ ...smallBtn, color: '#be3526' }} disabled={busy === 'toggle'} onClick={toggle}>{student.status === 'disabled' ? 'Enable account' : 'Disable account'}</button>
    </div>
  )
}

const AdminStudents = () => {
  const [students, setStudents] = useState(null)
  const [classes, setClasses] = useState([])
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [selectedId, setSelectedId] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([getAllStudents(), getAllClasses()])
      setStudents(s); setClasses(c); setError('')
    } catch (e) { setError('Students could not be loaded.') }
  }, [])
  useEffect(() => { load() }, [load])

  const selected = students && students.find((s) => s.id === selectedId)
  if (selected) return <StudentDetail student={selected} classes={classes} onBack={() => setSelectedId('')} onChanged={load} />

  const needle = q.trim().toLowerCase()
  const shown = (students || []).filter((s) => !needle || [s.firstName, s.lastName, s.username, String(s.studentNumber)].join(' ').toLowerCase().includes(needle))

  return (
    <div>
      <h2>Students</h2>
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!students && !error && <p>Loading...</p>}
      {students && (
        <>
          <input style={{ ...box, width: '100%', maxWidth: '320px', marginBottom: '15px' }} placeholder="Search by name, ID or number" value={q} onChange={(e) => setQ(e.target.value)} />
          {shown.length === 0 && <p style={{ color: '#666' }}>No students found.</p>}
          {shown.length > 0 && (
            <table className="dash-table">
              <thead><tr><th>#</th><th>Name</th><th>User ID</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id}>
                    <td>{s.studentNumber}</td><td>{s.firstName} {s.lastName}</td><td>{s.username}</td>
                    <td><span className={`status-badge ${s.status === 'disabled' ? '' : 'passed'}`}>{s.status || 'active'}</span></td>
                    <td><button className="sidebar-btn" style={smallBtn} onClick={() => setSelectedId(s.id)}>Manage</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  )
}

export default AdminStudents
