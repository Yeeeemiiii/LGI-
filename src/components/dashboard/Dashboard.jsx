import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import './dashboard.css'
import { usePortalAuth } from '../auth/PortalAuthContext'
import StudentPanels from './StudentPanels'
import TutorPanels from './TutorPanels'

// One shell, different menu and content per role (the role comes from the sign-in token).
const MENUS = {
  student: [
    { id: 'levels', label: 'My Levels', icon: 'fa fa-layer-group' },
    { id: 'grades', label: 'Grades & Feedback', icon: 'fa fa-graduation-cap' },
    { id: 'certificates', label: 'Certificates', icon: 'fa fa-certificate' },
    { id: 'help', label: 'Contact LGI', icon: 'fa fa-paper-plane' },
  ],
  tutor: [
    { id: 'students', label: 'My Students', icon: 'fa fa-users' },
    { id: 'classes', label: 'My Classes', icon: 'fa fa-chalkboard-teacher' },
    { id: 'help', label: 'Contact LGI', icon: 'fa fa-paper-plane' },
  ],
  admin: [
    { id: 'home', label: 'Overview', icon: 'fa fa-home' },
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
          {role === 'student' && activeTab !== 'help' && <StudentPanels tab={activeTab} uid={user.uid} />}
          {role === 'tutor' && activeTab !== 'help' && <TutorPanels tab={activeTab} uid={user.uid} />}
          {role === 'admin' && (
            <div>
              <h2>Admin</h2>
              <p style={{ color: '#666' }}>Admin tools (registrations, classes, tests) are not built yet.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export default Dashboard
