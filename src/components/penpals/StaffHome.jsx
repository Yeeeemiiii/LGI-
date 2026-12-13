import React from 'react'
import { usePenpalAuth } from './PenpalAuthContext'
import TeacherPanel from './TeacherPanel'
import ReviewPanel from './ReviewPanel'
import AdminPanel from './AdminPanel'

// One entry page for all staff roles. Each role sees its own tools; the rules and functions enforce the rest.
const StaffHome = () => {
  const { role } = usePenpalAuth()
  if (role === 'teacher') return <TeacherPanel />
  if (role === 'reviewer') return <ReviewPanel />
  return <AdminPanel />
}

export default StaffHome
