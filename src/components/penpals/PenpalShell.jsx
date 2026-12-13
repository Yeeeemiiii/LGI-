import React, { useEffect } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { PenpalAuthProvider, usePenpalAuth } from './PenpalAuthContext'
import { S } from './strings'
import './penpal-tokens.css'
import './penpals.css'

const Bar = () => {
  const { user, role, profile, logout } = usePenpalAuth()
  const navigate = useNavigate()
  const writer = role === 'student' || role === 'member' || role === 'teacher'
  const signOut = async () => { await logout(); navigate('/penpals/login') }
  return (
    <div className="pp-bar" role="banner">
      <Link to="/penpals" className="pp-brand"><span className="pp-stamp-mini" aria-hidden="true">✉</span> {S.brand}</Link>
      {user && (
        <div className="pp-nav" role="navigation" aria-label="Penpals">
          {writer && <NavLink to="/penpals" end>{S.nav.home}</NavLink>}
          {writer && <NavLink to="/penpals/find">{S.nav.find}</NavLink>}
          <NavLink to="/penpals/account">{S.nav.account}</NavLink>
          <span className="pp-who">{profile && profile.displayName ? profile.displayName : ''}</span>
          <button type="button" className="pp-link-btn" onClick={signOut}>{S.nav.signOut}</button>
        </div>
      )}
    </div>
  )
}

// Wraps every /penpals page: own sign-in state, own top bar, and a "do not index" tag (these pages are private).
const PenpalShell = () => {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => { document.head.removeChild(meta) }
  }, [])
  return (
    <PenpalAuthProvider>
      <div className="pp">
        <Bar />
        <main className="pp-main"><Outlet /></main>
        <div className="pp-foot" role="contentinfo"><Link to="/">{S.backToSite}</Link></div>
      </div>
    </PenpalAuthProvider>
  )
}

export default PenpalShell
