import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import './dashboard.css'
import { usePortalAuth } from '../auth/PortalAuthContext'
import StudentPanels from './StudentPanels'
import TutorPanels from './TutorPanels'
import AdminPanels from './AdminPanels'
import AccountPanel from './AccountPanel'

// One shell, different menu and content per role (the role comes from the sign-in token).
const MENUS = {
  student: [
    { id: 'levels', label: 'My Levels', icon: 'fa fa-layer-group' },
    { id: 'grades', label: 'Grades & Feedback', icon: 'fa fa-graduation-cap' },
    { id: 'tests', label: 'Tests', icon: 'fa fa-pen' },
    { id: 'certificates', label: 'Certificates', icon: 'fa fa-certificate' },
    { id: 'account', label: 'Account', icon: 'fa fa-user-cog' },
    { id: 'help', label: 'Contact LGI', icon: 'fa fa-paper-plane' },
  ],
  tutor: [
    { id: 'students', label: 'My Students', icon: 'fa fa-users' },
    { id: 'classes', label: 'My Classes', icon: 'fa fa-chalkboard-teacher' },
    { id: 'tests', label: 'Tests', icon: 'fa fa-pen' },
    { id: 'account', label: 'Account', icon: 'fa fa-user-cog' },
    { id: 'help', label: 'Contact LGI', icon: 'fa fa-paper-plane' },
  ],
  admin: [
    { id: 'registrations', label: 'Registrations', icon: 'fa fa-user-plus' },
    { id: 'students', label: 'Students', icon: 'fa fa-users' },
    { id: 'tutors', label: 'Tutors', icon: 'fa fa-chalkboard-teacher' },
    { id: 'classes', label: 'Classes', icon: 'fa fa-school' },
    { id: 'tests', label: 'Tests', icon: 'fa fa-pen' },
    { id: 'account', label: 'Account', icon: 'fa fa-user-cog' },
  ],
}

const Help = () => (
  <div>
    <h2>Contact LGI</h2>
    <p style={{ color: '#666' }}>
      For questions about your account, classes or marks, please write to{' '}
      <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a> or use the <Link to="/contact">contact page</Link>.
    </p>
  </div>
)

const Dashboard = () => {
  const { user, userId, role, logout } = usePortalAuth()
  const menu = MENUS[role] || []
  const [activeTab, setActiveTab] = useState(menu[0] ? menu[0].id : '')

  return (
    <section className="dashboard-page padding">
      <div className="container dashboard-container">

        <div className="dashboard-sidebar shadow">
          <div className="student-profile">
            <h3>{userId}</h3>
            <p style={{ textTransform: 'capitalize' }}>{role}</p>
          </div>
          <div className="sidebar-menu">
            {menu.map((m) => (
              <button key={m.id} className={`sidebar-btn ${activeTab === m.id ? 'active' : ''}`} onClick={() => setActiveTab(m.id)}>
                <i className={m.icon}></i> {m.label}
              </button>
            ))}
            <button className="sidebar-btn" onClick={logout} style={{ color: '#be3526', marginTop: '20px', borderTop: '1px solid #eee', borderRadius: '0', paddingTop: '20px' }}>
              <i className="fa fa-sign-out-alt"></i> Logout
            </button>
          </div>
        </div>

        <div className="dashboard-content shadow">
          {activeTab === 'help' && <Help />}
          {activeTab === 'account' && <AccountPanel />}
          {activeTab !== 'help' && activeTab !== 'account' && role === 'student' && <StudentPanels tab={activeTab} uid={user.uid} />}
          {activeTab !== 'help' && activeTab !== 'account' && role === 'tutor' && <TutorPanels tab={activeTab} uid={user.uid} />}
          {activeTab !== 'help' && activeTab !== 'account' && role === 'admin' && <AdminPanels tab={activeTab} />}
        </div>
      </div>
    </section>
  )
}

export default Dashboard
