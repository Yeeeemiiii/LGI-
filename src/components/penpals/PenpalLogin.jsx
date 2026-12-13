import React, { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { penpalConfigured } from '../../firebasePenpal'
import { S } from './strings'

const PenpalLogin = () => {
  const { user, loading, login } = usePenpalAuth()
  const [id, setId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const target = (location.state && location.state.from) || '/penpals'

  if (!loading && user) return <Navigate to={target} replace />

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(id, password)
      navigate(target, { replace: true })
    } catch (err) {
      // One message for every failure, so the page never reveals which usernames exist.
      setError(S.signIn.error)
    } finally {
      setBusy(false)
    }
  }

  if (!penpalConfigured) {
    return <div className="pp-card pp-narrow"><p>{S.signIn.unavailable}</p></div>
  }

  return (
    <div className="pp-card pp-narrow pp-login">
      <div className="pp-postmark" aria-hidden="true"><span>LGI</span><small>PENPALS</small></div>
      <h1>{S.signIn.title}</h1>
      <p className="pp-soft">{S.signIn.subtitle}</p>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      <form onSubmit={submit}>
        <div className="pp-field">
          <label htmlFor="pp-id">{S.signIn.idLabel}</label>
          <input id="pp-id" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false}
            value={id} onChange={(e) => setId(e.target.value)} required />
          <small>{S.signIn.idHint}</small>
        </div>
        <div className="pp-field">
          <label htmlFor="pp-pw">{S.signIn.passwordLabel}</label>
          <input id="pp-pw" type="password" autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <button type="submit" className="pp-btn" disabled={busy}>{busy ? S.signIn.busy : S.signIn.button}</button>
      </form>
    </div>
  )
}

export default PenpalLogin
