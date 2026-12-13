import React from 'react'
import AdminRegistrations from './AdminRegistrations'
import AdminStudents from './AdminStudents'
import AdminTutors from './AdminTutors'
import AdminClasses from './AdminClasses'
import TestManager from './TestManager'
import { getAllClasses } from './portalData'

// Admin tabs. Each part loads and checks its own data; the server checks the role again.
const AdminTests = () => {
  const [classes, setClasses] = React.useState(null)
  React.useEffect(() => { getAllClasses().then(setClasses).catch(() => setClasses([])) }, [])
  if (!classes) return <p>Loading...</p>
  return <TestManager classes={classes} />
}

const AdminPanels = ({ tab }) => {
  if (tab === 'students') return <AdminStudents />
  if (tab === 'tutors') return <AdminTutors />
  if (tab === 'classes') return <AdminClasses />
  if (tab === 'tests') return <AdminTests />
  return <AdminRegistrations />
}

export default AdminPanels
