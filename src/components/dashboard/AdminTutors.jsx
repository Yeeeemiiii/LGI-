import React, { useEffect, useState, useCallback } from 'react'
import { getTutors, createTutor, resetPassword, sendSetupLink, setUserDisabled, errorText } from './portalData'
import Credentials from './Credentials'
import AccessNotice from './AccessNotice'

const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
const smallBtn = { width: 'auto', padding: '6px 12px', display: 'inline-block' }
const EMPTY = { userId: '', name: '', languages: '', email: '' }

const AdminTutors = () => {
  const [tutors, setTutors] = useState(null)
  const [error, setError] = useState('')
  const [creds, setCreds] = useState(null)
  const [f, setF] = useState(EMPTY)
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try { setTutors(await getTutors()); setError('') } catch (e) { setError('Tutors could not be loaded.') }
  }, [])
  useEffect(() => { load() }, [load])

  const add = async (e) => {
    e.preventDefault(); setFormErr('')
    if (!f.userId.trim() || !f.name.trim()) { setFormErr('A user ID and the tutor\'s name are required.'); return }
    setBusy('add')
    try {
      const out = await createTutor({ userId: f.userId, name: f.name, languages: f.languages.split(',').map((x) => x.trim()).filter(Boolean), email: f.email.trim() })
      setCreds({ ...out, title: 'Tutor account created.', kind: 'access' })
      setF(EMPTY); await load()
    } catch (x) { setFormErr(errorText(x)) }
    setBusy('')
  }

  const invite = async (t) => {
    const typed = window.prompt('Send the set-password link to which e-mail address?\nLeave empty to use the address saved for ' + t.name + '.', '')
    if (typed === null) return
    setBusy(t.id); setError('')
    try { setCreds({ ...(await sendSetupLink({ userId: t.userId, email: typed.trim() })), title: 'Link created.', kind: 'access' }) } catch (x) { setError(errorText(x)) }
    setBusy('')
  }

  const reset = async (t) => {
    if (!window.confirm('Reset the password of ' + t.name + ' (' + t.userId + ')? The old password stops working.')) return
    setBusy(t.id); setError('')
    try { setCreds({ ...(await resetPassword({ userId: t.userId })), title: 'Password reset.' }) } catch (x) { setError(errorText(x)) }
    setBusy('')
  }

  const toggle = async (t) => {
    const disable = t.status !== 'disabled'
    if (!window.confirm((disable ? 'Disable ' : 'Enable ') + t.name + '? ' + (disable ? 'They will be signed out and cannot sign in until enabled again. Their classes keep the assignment until you change the tutor.' : ''))) return
    setBusy(t.id); setError('')
    try { await setUserDisabled({ userId: t.userId, disabled: disable }); await load() } catch (x) { setError(errorText(x)) }
    setBusy('')
  }

  return (
    <div>
      <h2>Tutors</h2>
      {creds && (creds.kind === 'access' ? <AccessNotice info={creds} onClose={() => setCreds(null)} /> : <Credentials info={creds} onClose={() => setCreds(null)} />)}
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!tutors && !error && <p>Loading...</p>}
      {tutors && tutors.length === 0 && <p style={{ color: '#666' }}>No tutors yet.</p>}
      {tutors && tutors.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Name</th><th>User ID</th><th>Languages</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {tutors.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td><td>{t.userId}</td><td>{(t.languages || []).join(', ')}</td>
                <td><span className={`status-badge ${t.status === 'disabled' ? '' : 'passed'}`}>{t.status || 'active'}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="sidebar-btn" style={smallBtn} disabled={busy === t.id} onClick={() => invite(t)}>E-mail a set-password link</button>{' '}
                  <button className="sidebar-btn" style={smallBtn} disabled={busy === t.id} onClick={() => reset(t)}>Reset password (show once)</button>{' '}
                  <button className="sidebar-btn" style={{ ...smallBtn, color: '#be3526' }} disabled={busy === t.id} onClick={() => toggle(t)}>{t.status === 'disabled' ? 'Enable' : 'Disable'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h4 style={{ margin: '25px 0 5px' }}>Add a tutor</h4>
      <p style={{ color: '#666', fontSize: '13px' }}>Create the account only after HR has chosen the tutor. The tutor gets an e-mail with a one-time link to choose a password; no password is shown. Then assign the tutor to classes under Classes.</p>
      <form onSubmit={add} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '10px 0 20px' }}>
        <input style={{ ...box, flex: '1 1 160px' }} placeholder="User ID (e.g. firstname.lastname)" value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} maxLength={40} />
        <input style={{ ...box, flex: '1 1 180px' }} placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} />
        <input style={{ ...box, flex: '1 1 180px' }} placeholder="Languages (comma separated)" value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} maxLength={150} />
        <input style={{ ...box, flex: '1 1 200px' }} type="email" placeholder="E-mail for the set-password link" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={200} />
        <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy === 'add'}>{busy === 'add' ? 'SAVING...' : 'ADD TUTOR'}</button>
        {formErr && <p style={{ color: '#be3526', width: '100%' }}>{formErr}</p>}
      </form>
    </div>
  )
}

export default AdminTutors
