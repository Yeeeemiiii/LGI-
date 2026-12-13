import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut,
  reauthenticateWithCredential, EmailAuthProvider, updatePassword
} from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { penpalAuth, penpalDb, penpalConfigured } from '../../firebasePenpal'

const PenpalAuthContext = createContext(null)

export const STUDENT_EMAIL_DOMAIN = 'students.penpals.invalid'
export const ROLES = ['admin', 'reviewer', 'teacher', 'student', 'member']

// Students type a short username; Firebase Auth needs an email-shaped id. Adults and staff type their email.
export function identifierToEmail(input) {
  const raw = String(input || '').trim()
  if (raw.includes('@')) return raw.toLowerCase()
  const id = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').replace(/[^a-z0-9._-]/g, '')
  return id ? `${id}@${STUDENT_EMAIL_DOMAIN}` : ''
}

export const PenpalAuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState(null)
  const [schoolId, setSchoolId] = useState('')
  const [profile, setProfile] = useState(null) // the signed-in person's own users/{uid} record
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (currentUser, forceRefresh) => {
    if (!currentUser) {
      setRole(null); setSchoolId(''); setProfile(null); setUser(null)
      return
    }
    // The role is a custom claim set only by server code, never by the browser.
    const token = await currentUser.getIdTokenResult(forceRefresh === true)
    const claimRole = token.claims.role
    setRole(ROLES.includes(claimRole) ? claimRole : null)
    setSchoolId(token.claims.schoolId || '')
    try {
      const snap = await getDoc(doc(penpalDb, 'users', currentUser.uid))
      setProfile(snap.exists() ? { uid: currentUser.uid, ...snap.data() } : null)
    } catch (e) {
      setProfile(null)
    }
    setUser(currentUser)
  }, [])

  useEffect(() => {
    if (!penpalConfigured) {
      setLoading(false)
      return undefined
    }
    const unsubscribe = onAuthStateChanged(penpalAuth, async (currentUser) => {
      await load(currentUser, false)
      setLoading(false)
    })
    return () => unsubscribe()
  }, [load])

  const login = useCallback(async (identifier, password) => {
    if (!penpalConfigured) throw new Error('penpal-not-configured')
    const email = identifierToEmail(identifier)
    if (!email) throw new Error('missing-id')
    await signInWithEmailAndPassword(penpalAuth, email, password)
  }, [])

  const logout = useCallback(() => (penpalConfigured ? signOut(penpalAuth) : Promise.resolve()), [])

  // After a server change to this account (new role, new profile) the browser must fetch a fresh token.
  const refresh = useCallback(() => load(penpalAuth && penpalAuth.currentUser, true), [load])

  // Changing a password needs the current one again, even when signed in.
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const current = penpalAuth && penpalAuth.currentUser
    if (!current) throw new Error('not-signed-in')
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, currentPassword))
    await updatePassword(current, newPassword)
  }, [])

  const value = { user, uid: user ? user.uid : '', role, schoolId, profile, loading, login, logout, refresh, changePassword }
  return <PenpalAuthContext.Provider value={value}>{children}</PenpalAuthContext.Provider>
}

export const usePenpalAuth = () => {
  const ctx = useContext(PenpalAuthContext)
  if (!ctx) throw new Error('usePenpalAuth must be used inside PenpalAuthProvider')
  return ctx
}
