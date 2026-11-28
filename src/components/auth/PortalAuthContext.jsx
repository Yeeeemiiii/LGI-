import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { portalAuth, portalConfigured } from '../../firebasePortal'
import { userIdToEmail, emailToUserId, ROLES } from './portalAuth'

const PortalAuthContext = createContext(null)

export const PortalAuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState(null)   // 'admin' | 'tutor' | 'student' | null (no role = no access)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!portalConfigured) {
      setLoading(false)
      return undefined
    }
    const unsubscribe = onAuthStateChanged(portalAuth, async (currentUser) => {
      if (currentUser) {
        // The role is a custom claim set only by server code, never by the browser.
        const token = await currentUser.getIdTokenResult()
        const claimRole = token.claims.role
        setRole(ROLES.includes(claimRole) ? claimRole : null)
      } else {
        setRole(null)
      }
      setUser(currentUser)
      setLoading(false)
    })
    return () => unsubscribe()
  }, [])

  const login = useCallback(async (userId, password) => {
    if (!portalConfigured) throw new Error('portal-not-configured')
    const email = userIdToEmail(userId)
    if (!email) throw new Error('missing-user-id')
    await signInWithEmailAndPassword(portalAuth, email, password)
  }, [])

  const logout = useCallback(() => (portalConfigured ? signOut(portalAuth) : Promise.resolve()), [])

  const value = {
    user,
    role,
    loading,
    userId: user ? emailToUserId(user.email) : '',
    login,
    logout
  }

  return <PortalAuthContext.Provider value={value}>{children}</PortalAuthContext.Provider>
}

export const usePortalAuth = () => {
  const ctx = useContext(PortalAuthContext)
  if (!ctx) throw new Error('usePortalAuth must be used inside PortalAuthProvider')
  return ctx
}
