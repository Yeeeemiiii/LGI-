import React, { useEffect } from 'react'
import Header from './components/common/heading/Header'
import "./App.css"
import "./components/common/heading/header.css"
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from "react-router-dom";
import Home from './components/home/Home';
import About from './components/about/About';
import CourseHome from './components/allcourses/CourseHome';
import Languages from './components/allcourses/Languages';
import Enroll from './components/enroll/Enroll';
import PlacementTest from './components/placement/PlacementTest';
import Team from './components/team/Team';
import Pricing from './components/pricing/Pricing';
import Programs from './components/programs/Programs';
import Blog from './components/blog/Blog';
import Community from './components/community/Community';
import Contact from './components/contact/Contact';
import Footer from './components/footer/Footer';
import Library from './components/library/Library';
import Login from './components/auth/Login';
import Terms from './components/legal/Terms';
import NotFound from './components/common/NotFound';
import Dashboard from './components/dashboard/Dashboard';
import CertificatePage from './components/dashboard/CertificatePage';
import SetPassword from './components/auth/SetPassword';
import { PortalAuthProvider } from './components/auth/PortalAuthContext';
import ProtectedRoute from './components/auth/ProtectedRoute';
import PenpalShell from './components/penpals/PenpalShell';
import PenpalRoute from './components/penpals/PenpalRoute';
import PenpalLogin from './components/penpals/PenpalLogin';
import PenpalHome from './components/penpals/PenpalHome';
import FindPenpal from './components/penpals/FindPenpal';
import PairingPage from './components/penpals/PairingPage';
import WriteLetter from './components/penpals/WriteLetter';
import LetterView from './components/penpals/LetterView';
import PenpalAccount from './components/penpals/PenpalAccount';
import StaffHome from './components/penpals/StaffHome';
import AdminBlog from './components/admin/AdminBlog';
import SingleBlog from './components/blog/SingleBlog'
import Feedback from './components/feedback/Feedback'
import Imprint from './components/legal/Imprint'
import Privacy from './components/legal/Privacy'
import CookieConsent from './components/common/cookie/CookieConsent'
import RouteSeo from './components/common/seo/RouteSeo'


// Scrolls to the top of the page whenever the route changes
const ScrollToTop = () => {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

// Sends capitalised URLs such as /About to the lowercase version (/about).
// Only the first segment is changed, so blog article ids keep their case.
const LowercasePath = () => {
  const { pathname, search, hash } = useLocation()
  const [, first = '', ...rest] = pathname.split('/')
  const lower = first.toLowerCase()
  if (first === lower) return null
  return <Navigate to={`/${[lower, ...rest].join('/')}${search}${hash}`} replace />
}

const App = () => {
  return (
    <>
      <PortalAuthProvider>
      <Router>
        <ScrollToTop />
        <LowercasePath />
        <RouteSeo />
        <Header />
        <Routes>
          {/* Main Pages */}
          <Route path='/' element={<Home />} />
          <Route path='/about' element={<About />} />
          <Route path='/courses' element={<CourseHome />} />
          <Route path='/languages' element={<Languages />} />
          <Route path='/enroll' element={<Enroll />} />
          <Route path='/team' element={<Team />} />
          <Route path='/resources' element={<Pricing />} />
          <Route path='/programs' element={<Programs />} />
          <Route path='/blog' element={<Blog />} />
          <Route path='/blog/:id' element={<SingleBlog />} />
          <Route path='/community' element={<Community />} />
          <Route path='/contact' element={<Contact />} />
          <Route path='/placement-test' element={<PlacementTest />} />
          <Route path='/library' element={<Library />} />
          <Route path='/feedback' element={<Feedback />} />
          <Route path='/imprint' element={<Imprint />} />
          <Route path='/privacy' element={<Privacy />} />
          <Route path='/terms' element={<Terms />} />
          <Route path='/login' element={<Login />} />
          <Route path='/set-password' element={<SetPassword />} />
          <Route path='/dashboard' element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path='/certificate/:uid/:id' element={<ProtectedRoute><CertificatePage /></ProtectedRoute>} />
          <Route path='/admin-blog' element={<AdminBlog />} />
          <Route path='/penpals' element={<PenpalShell />}>
            <Route path='login' element={<PenpalLogin />} />
            <Route index element={<PenpalRoute><PenpalHome /></PenpalRoute>} />
            <Route path='find' element={<PenpalRoute allow={['student', 'member']}><FindPenpal /></PenpalRoute>} />
            <Route path='pairing/:pairId' element={<PenpalRoute allow={['student', 'member', 'teacher']}><PairingPage /></PenpalRoute>} />
            <Route path='write/:pairId' element={<PenpalRoute allow={['student', 'member']}><WriteLetter /></PenpalRoute>} />
            <Route path='letter/:id' element={<PenpalRoute allow={['student', 'member', 'teacher']}><LetterView /></PenpalRoute>} />
            <Route path='account' element={<PenpalRoute><PenpalAccount /></PenpalRoute>} />
            <Route path='staff' element={<PenpalRoute allow={['admin', 'reviewer', 'teacher']}><StaffHome /></PenpalRoute>} />
          </Route>
          <Route path='*' element={<NotFound />} />
          {/* You can add more routes for other pages here */}
          {/* <Route path='/about' element={<h1>About Us</h1>} /> */}

          {/* New Language School Pages */}
          {/* Adding these lines uses 'Route' and fixes the warning */}
          {/* <Route path='/login' element={<StudentLogin />} /> */}
          {/* <Route path='/dashboard' element={<StudentDashboard />} /> */}
        </Routes>
        <Footer />
        <CookieConsent />
      </Router>
      </PortalAuthProvider>
    </>
  )
}

export default App