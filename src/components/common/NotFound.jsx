import React from 'react'
import { Link } from 'react-router-dom'
import Back from './back/Back'
import '../legal/legal.css'

const NotFound = () => (
  <>
    <Back title="Page not found" />
    <section className="legal-page">
      <div className="legal-card">
        <h2>We could not find this page</h2>
        <p>
          The address may be mistyped or the page may have moved. Go back to the{' '}
          <Link to="/">home page</Link>, see our <Link to="/courses">courses</Link>, or{' '}
          <Link to="/contact">contact us</Link>.
        </p>
      </div>
    </section>
  </>
)

export default NotFound
