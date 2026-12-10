import React, { useEffect, useState, useCallback } from 'react'
import { getRegistrations, getAllClasses, addRegistration, rejectRegistration, approveRegistration } from './portalData'

const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
const EMPTY = { firstName: '', lastName: '', ageGroup: 'adult', classId: '', guardianName: '', guardianEmail: '', guardianPhone: '' }

// Shown once after approval. The password is not stored anywhere; it cannot be shown again.
const Credentials = ({ info, onClose }) => (
  <div style={{ background: 'rgba(70,145,71,0.1)', border: '1px solid #469147', borderRadius: '6px', padding: '15px', marginBottom: '20px' }}>
    <strong>Account created. Copy these now: the password is shown only once.</strong>
    <p style={{ margin: '10px 0 0', fontFamily: 'monospace', fontSize: '15px' }}>
      User ID: {info.userId}<br />Password: {info.password}
    </p>
    <p style={{ color: '#555', fontSize: '13px', margin: '8px 0' }}>
      Give these to the student{info.minor ? ' and to the parent or guardian' : ''} securely. They sign in at lgimpact.org/login.
    </p>
    <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px' }} onClick={onClose}>I have copied them</button>
  </div>
)

const AdminPanels = () => {
  const [regs, setRegs] = useState(null)
  const [classes, setClasses] = useState([])
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [creds, setCreds] = useState(null)
  const [f, setF] = useState(EMPTY)
  const [formErr, setFormErr] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([getRegistrations(), getAllClasses()])
      setRegs(r); setClasses(c); setError('')
    } catch (e) { setError('Registrations could not be loaded.') }
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const approve = async (r) => {
    setBusyId(r.id); setError('')
    try {
      const out = await approveRegistration(r.id)
      setCreds({ ...out, minor: r.ageGroup === 'minor' })
    } catch (e) { setError('Could not approve: ' + (e.message || 'unknown error')) }
    setBusyId(''); load()
  }

  const reject = async (r) => {
    if (!window.confirm('Reject the registration of ' + r.firstName + ' ' + r.lastName + '?')) return
    setBusyId(r.id)
    try { await rejectRegistration(r.id) } catch (e) { setError('Could not reject.') }
    setBusyId(''); load()
  }

  const add = async (e) => {
    e.preventDefault(); setFormErr('')
    if (!f.firstName.trim() || !f.lastName.trim()) { setFormErr('First and last name are required.'); return }
    if (f.ageGroup === 'minor' && (!f.guardianName.trim() || !(f.guardianEmail.trim() || f.guardianPhone.trim()))) {
      setFormErr('For under-18s, enter the guardian name and an email or phone.'); return
    }
    setSaving(true)
    try { await addRegistration(f); setF(EMPTY); await load() } catch (x) { setFormErr('Could not save the registration.') }
    setSaving(false)
  }

  const open = (regs || []).filter((r) => ['pending', 'failed', 'processing'].includes(r.status))
  const done = (regs || []).filter((r) => ['approved', 'rejected'].includes(r.status))
  const clsName = (id) => { const c = classes.find((x) => x.id === id); return c ? `${c.language} ${c.level}${c.term ? ' (' + c.term + ')' : ''}` : (id || '') }

  return (
    <div>
      <h2>Registrations</h2>
      {creds && <Credentials info={creds} onClose={() => setCreds(null)} />}
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!regs && !error && <p>Loading...</p>}

      {regs && (
        <>
          <h4 style={{ margin: '10px 0' }}>Waiting for approval</h4>
          {open.length === 0 && <p style={{ color: '#666' }}>Nothing waiting.</p>}
          {open.length > 0 && (
            <table className="dash-table">
              <thead><tr><th>Name</th><th>Age</th><th>Class</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {open.map((r) => (
                  <tr key={r.id}>
                    <td>{r.firstName} {r.lastName}</td>
                    <td>{r.ageGroup === 'minor' ? 'Under 18' : 'Adult'}</td>
                    <td>{clsName(r.classId)}</td>
                    <td><span className="status-badge">{r.status}</span>{r.error ? <div style={{ color: '#be3526', fontSize: '12px' }}>{r.error}</div> : null}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px', display: 'inline-block' }} disabled={busyId === r.id || r.status === 'processing'} onClick={() => approve(r)}>{busyId === r.id ? 'Working...' : 'Approve'}</button>{' '}
                      <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px', display: 'inline-block', color: '#be3526' }} disabled={busyId === r.id} onClick={() => reject(r)}>Reject</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h4 style={{ margin: '25px 0 5px' }}>Add a registration</h4>
          <p style={{ color: '#666', fontSize: '13px' }}>For people you register yourself. It then waits above until you approve it.</p>
          <form onSubmit={add} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '10px 0 20px' }}>
            <input style={{ ...box, flex: '1 1 140px' }} placeholder="First name" value={f.firstName} onChange={set('firstName')} maxLength={60} />
            <input style={{ ...box, flex: '1 1 140px' }} placeholder="Last name" value={f.lastName} onChange={set('lastName')} maxLength={60} />
            <select style={box} value={f.ageGroup} onChange={set('ageGroup')}>
              <option value="adult">Adult</option><option value="minor">Under 18</option>
            </select>
            <select style={box} value={f.classId} onChange={set('classId')}>
              <option value="">No class yet</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{clsName(c.id)}</option>)}
            </select>
            {f.ageGroup === 'minor' && (
              <>
                <input style={{ ...box, flex: '1 1 160px' }} placeholder="Guardian name" value={f.guardianName} onChange={set('guardianName')} maxLength={100} />
                <input style={{ ...box, flex: '1 1 160px' }} placeholder="Guardian email" value={f.guardianEmail} onChange={set('guardianEmail')} maxLength={120} />
                <input style={{ ...box, flex: '1 1 140px' }} placeholder="Guardian phone" value={f.guardianPhone} onChange={set('guardianPhone')} maxLength={40} />
              </>
            )}
            <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={saving}>{saving ? 'SAVING...' : 'ADD'}</button>
            {formErr && <p style={{ color: '#be3526', width: '100%' }}>{formErr}</p>}
          </form>

          {done.length > 0 && (
            <>
              <h4 style={{ margin: '10px 0' }}>Decided</h4>
              <table className="dash-table">
                <thead><tr><th>Name</th><th>Status</th><th>Student ID</th></tr></thead>
                <tbody>{done.map((r) => <tr key={r.id}><td>{r.firstName} {r.lastName}</td><td><span className={`status-badge ${r.status === 'approved' ? 'passed' : ''}`}>{r.status}</span></td><td>{r.username || ''}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default AdminPanels
