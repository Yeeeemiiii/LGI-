import React, { useState } from 'react'
import { usePortalAuth } from '../auth/PortalAuthContext'

const box = { border: '1px solid #ddd', padding: '10px', borderRadius: '5px', outline: 'none', width: '100%', maxWidth: '360px', display: 'block', marginBottom: '10px' }

// Change your own password (all roles). Needs the current password again.
const AccountPanel = () => {
  const { userId, role, changePassword } = usePortalAuth()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState({ ok: false, text: '' })
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setMsg({ ok: false, text: '' })
    if (next.length < 10) return setMsg({ ok: false, text: 'The new password needs at least 10 characters.' })
    if (next !== again) return setMsg({ ok: false, text: 'The new password and its repeat do not match.' })
    if (next === cur) return setMsg({ ok: false, text: 'Choose a password different from the current one.' })
    setBusy(true)
    try {
      await changePassword(cur, next)
      setCur(''); setNext(''); setAgain('')
      setMsg({ ok: true, text: 'Your password has been changed.' })
    } catch (err) {
      const code = err && err.code
      let text = 'The password could not be changed. Please try again.'
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') text = 'The current password is not correct.'
      else if (code === 'auth/too-many-requests') text = 'Too many attempts. Please wait a few minutes and try again.'
      else if (code === 'auth/weak-password') text = 'That password is too weak. Use a longer one.'
      setMsg({ ok: false, text })
    }
    setBusy(false)
  }

  return (
    <div>
      <h2>Account</h2>
      <p style={{ color: '#666', marginBottom: '15px' }}>Signed in as <strong>{userId}</strong> ({role}).</p>
      <h4 style={{ margin: '10px 0' }}>Change password</h4>
      <form onSubmit={submit}>
        <input style={box} type="password" autoComplete="current-password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} required />
        <input style={box} type="password" autoComplete="new-password" placeholder="New password (10 characters or more)" value={next} onChange={(e) => setNext(e.target.value)} required />
        <input style={box} type="password" autoComplete="new-password" placeholder="Repeat new password" value={again} onChange={(e) => setAgain(e.target.value)} required />
        <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy}>{busy ? 'SAVING...' : 'CHANGE PASSWORD'}</button>
      </form>
      {msg.text && <p role="status" style={{ marginTop: '12px', color: msg.ok ? '#1ba415' : '#be3526' }}>{msg.text}</p>}
      <p style={{ color: '#666', fontSize: '13px', marginTop: '18px' }}>Forgot your password? Ask LGI to reset it for you.</p>
    </div>
  )
}

export default AccountPanel
