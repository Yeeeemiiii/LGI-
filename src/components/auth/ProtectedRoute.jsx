import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { usePortalAuth } from './PortalAuthContext'

// Hides a page from signed-out visitors and from accounts without an allowed role.
// This is for convenience only. The real protection is the Firestore security rules.
const ProtectedRoute = ({ allow = ['admin', 'tutor', 'student'], children }) => {
  const { user, role, loading, logout } = usePortalAuth()
  const location = useLocation()

  if (loading) {
    return <p style={{ textAlign: 'center', padding: '120px 20px' }}>Checking your session...</p>
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (!role || !allow.includes(role)) {
    return (
      <section className="login-page padding">
        <div className="login-card shadow">
          <h2>Access not set up</h2>
          <p className="subtitle">
            Your account is signed in but has no access to this page yet. Please contact LGI.
          </p>
          <button type="button" className="outline-btn" onClick={logout}>SIGN OUT</button>
        </div>
      </section>
    )
  }

  return children
}

export default ProtectedRoute
