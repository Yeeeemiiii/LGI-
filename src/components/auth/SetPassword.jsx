import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { httpsCallable } from 'firebase/functions'
import { portalFunctions, portalConfigured } from '../../firebasePortal'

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

  const box = { maxWidth: '460px', margin: '40px auto', padding: '30px', background: '#fff', borderRadius: '8px' }
  const input = { width: '100%', padding: '10px', margin: '6px 0 14px', border: '1px solid #ddd', borderRadius: '5px' }

  return (
    <section className="padding">
      <div className="container">
        <div className="shadow" style={box}>
          <h2>Choose your password</h2>
          {doneUser ? (
            <>
              <p>Your password is saved. Your User ID is <strong>{doneUser}</strong>.</p>
              <p><Link to="/login">Go to the sign-in page</Link></p>
            </>
          ) : !token ? (
            <p>This page needs the link from your LGI e-mail. Please open the link in the e-mail again, or ask LGI for a new one.</p>
          ) : (
            <form onSubmit={submit}>
              <label>New password (at least 10 characters)
                <input type="password" autoComplete="new-password" style={input} value={pw} onChange={(e) => setPw(e.target.value)} />
              </label>
              <label>Repeat the password
                <input type="password" autoComplete="new-password" style={input} value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </label>
              {error && <p style={{ color: '#be3526' }}>{error}</p>}
              <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy}>{busy ? 'SAVING...' : 'SAVE PASSWORD'}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  )
}

export default SetPassword
