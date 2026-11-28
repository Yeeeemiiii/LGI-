import React, { useState } from 'react'
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom'
import { usePortalAuth } from './PortalAuthContext'
import './auth.css'

const Login = () => {
  const [userId, setUserId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { user, loading, login } = usePortalAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const target = (location.state && location.state.from) || '/dashboard'

  // Already signed in: go straight to the portal.
  if (!loading && user) {
    return <Navigate to={target} replace />
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(userId, password)
      navigate(target, { replace: true })
    } catch (err) {
      // One generic message for every failure, so the page never reveals which user ids exist.
      setError('Incorrect user ID or password. Please try again, or contact LGI.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section className="login-page padding">
        <div className="login-card shadow">

          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <Link to="/" style={{ color: '#be3526', textDecoration: 'none', fontWeight: '600', fontSize: '14px' }}>
              <i className="fa fa-arrow-left"></i> Back to Website
            </Link>
          </div>

          <h2>Welcome Back</h2>
          <p className="subtitle">Log in to access classes, tests, grades and certificates.</p>

          {error && (
            <div role="alert" style={{ background: 'rgba(220, 53, 69, 0.1)', color: '#b02a37', padding: '12px', borderRadius: '5px', marginBottom: '20px', fontSize: '14px' }}>
              {error}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label htmlFor="portal-user-id">User ID</label>
              <input
                id="portal-user-id"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="firstname.lastname.123"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="portal-password">Password</label>
              <input
                id="portal-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="outline-btn" disabled={busy}>
              {busy ? 'SIGNING IN...' : 'ACCESS DASHBOARD'}
            </button>
          </form>
        </div>
      </section>
    </>
  )
}

export default Login
