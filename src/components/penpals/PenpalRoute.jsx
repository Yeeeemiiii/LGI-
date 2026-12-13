import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { S } from './strings'

// Hides a page from signed-out visitors and from roles that should not see it.
// This is for convenience only. The real protection is the Firestore security rules and the Cloud Functions.
const PenpalRoute = ({ allow, children }) => {
  const { user, role, loading, logout } = usePenpalAuth()
  const location = useLocation()

  if (loading) return <p className="pp-center">{S.loading}</p>
  if (!user) return <Navigate to="/penpals/login" replace state={{ from: location.pathname }} />
  if (!role || (allow && !allow.includes(role))) {
    return (
      <div className="pp-card pp-narrow">
        <h2>{S.access.noRoleTitle}</h2>
        <p>{S.access.noRole}</p>
        <button type="button" className="pp-btn pp-btn-outline" onClick={logout}>{S.nav.signOut}</button>
      </div>
    )
  }
  return children
}

export default PenpalRoute
