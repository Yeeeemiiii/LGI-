import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, reauthenticateWithCredential, EmailAuthProvider, updatePassword } from 'firebase/auth'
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

  // Changing a password needs the current one again, even when signed in.
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const current = portalAuth && portalAuth.currentUser
    if (!current) throw new Error('not-signed-in')
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, currentPassword))
    await updatePassword(current, newPassword)
  }, [])

  const logout = useCallback(() => (portalConfigured ? signOut(portalAuth) : Promise.resolve()), [])

  const value = {
    user,
    role,
    loading,
    userId: user ? emailToUserId(user.email) : '',
    login,
    logout,
    changePassword
  }

  return <PortalAuthContext.Provider value={value}>{children}</PortalAuthContext.Provider>
}

export const usePortalAuth = () => {
  const ctx = useContext(PortalAuthContext)
  if (!ctx) throw new Error('usePortalAuth must be used inside PortalAuthProvider')
  return ctx
}
