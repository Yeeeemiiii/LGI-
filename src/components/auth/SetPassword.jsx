import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { httpsCallable } from 'firebase/functions'
import { portalFunctions, portalConfigured } from '../../firebasePortal'
import './auth.css'

// Opened from the e-mailed link: https://lgimpact.org/set-password#<token>
// The token is in the part after "#", so it never reaches a server log. It is removed from the address bar right away.
const SetPassword = () => {
  const [token, setToken] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [doneUser, setDoneUser] = useState('')

  useEffect(() => {
    const t = (window.location.hash || '').replace(/^#/, '')
    setToken(t)
    if (t) window.history.replaceState(null, '', window.location.pathname)
  }, [])

  const submit = async (e) => {
    e.preventDefault(); setError('')
    if (pw.length < 10) return setError('Please use at least 10 characters.')
    if (pw !== pw2) return setError('The two passwords are not the same.')
    if (!portalConfigured || !portalFunctions) return setError('The portal is not available right now. Please try again later.')
    setBusy(true)
    try {
      const res = await httpsCallable(portalFunctions, 'completePasswordSetup')({ token, password: pw })
      setDoneUser(res.data.userId)
    } catch (x) {
      setError(x && x.message && !/internal/i.test(x.message) ? x.message : 'Something went wrong. Please try again or ask LGI for a new link.')
    }
    setBusy(false)
  }

  return (
    <section className="login-page">
      <div className="login-card shadow">
        <h2>Choose your password</h2>
        {doneUser ? (
          <>
            <p className="subtitle">Your password is saved.</p>
            <p style={{ textAlign: 'center', wordBreak: 'break-word' }}>Your User ID is <strong>{doneUser}</strong></p>
            <p style={{ textAlign: 'center', marginTop: '20px' }}><Link to="/login">Go to the sign-in page</Link></p>
          </>
        ) : !token ? (
          <p className="subtitle">This page needs the link from your LGI e-mail. Please open the link in the e-mail again, or ask LGI for a new one.</p>
        ) : (
          <form onSubmit={submit}>
            <p className="subtitle">Use at least 10 characters.</p>
            <div className="form-group">
              <label htmlFor="sp-new">New password</label>
              <input id="sp-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="sp-new2">Repeat the password</label>
              <input id="sp-new2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
            {error && <p style={{ color: '#be3526', fontSize: '14px', marginBottom: '10px' }}>{error}</p>}
            <button type="submit" className="outline-btn" disabled={busy}>{busy ? 'SAVING...' : 'SAVE PASSWORD'}</button>
          </form>
        )}
      </div>
    </section>
  )
}

export default SetPassword
