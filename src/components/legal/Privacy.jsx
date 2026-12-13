import React from 'react'
import Back from '../common/back/Back'
import { openCookieSettings } from '../common/cookie/CookieConsent'
import './legal.css'

// DRAFT text, NOT yet reviewed by a lawyer. Do not deploy before the review.
// Open points from the "LGI legal pages draft" document that must be settled first:
// - Netlify log retention, GA4 retention set to 2 months, data processing terms accepted
// - Firestore location of lgi-foundation (section 5)
// - confirm the placement test stores nothing; DPO statement; transfers wording
const Privacy = () => (
  <>
    <Back title="Privacy Policy" />
    <section className="legal-page">
      <div className="legal-card">
        <p className="legal-updated">Last updated: 29 November 2026</p>

        <h2>1. Who is responsible</h2>
        <p>
          Languages for Growth and Impact Foundation (LGI), Number 2, Pipeline Street, Kubwa,
          FCT 901101, Nigeria, registered with the Corporate Affairs Commission under number
          7905175. Questions about your data: Yemi Oluwaloseyi,{' '}
          <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a>. LGI has not
          appointed a data protection officer.
        </p>

        <h2>2. What we collect, why, and how long we keep it</h2>
        <div className="legal-table-wrap">
          <table>
            <thead>
              <tr><th>Where</th><th>Data</th><th>Purpose and legal basis</th><th>Kept for</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Enrolment form</td>
                <td>Chosen language, level and schedule; first and last name; email; phone number; date of birth; how you heard about us; for applicants under 18, a parent or guardian's name and email</td>
                <td>Handling your application, contacting you, placing you in a class, and creating your student account after we approve your registration (contract steps, Art. 6(1)(b) GDPR). For applicants under 18, the parent or guardian's consent (Art. 6(1)(a) and Art. 8)</td>
                <td>Applicants who do not enrol: 12 months after the application. Enrolled students: while the account is active, plus 3 years so certificates and grades can still be verified. Then deleted or anonymised</td>
              </tr>
              <tr>
                <td>Contact form</td>
                <td>Name, email, subject, message</td>
                <td>Answering your message (legitimate interest, Art. 6(1)(f))</td>
                <td>12 months after the last message</td>
              </tr>
              <tr>
                <td>Feedback form</td>
                <td>Name, email, category, rating, message</td>
                <td>Improving our courses and website (legitimate interest)</td>
                <td>24 months</td>
              </tr>
              <tr>
                <td>Blog comments</td>
                <td>The name you type, your comment, the time</td>
                <td>Showing your comment publicly under the post (your consent when you post)</td>
                <td>Until you ask us to remove it or the post is removed</td>
              </tr>
              <tr>
                <td>Website visit</td>
                <td>IP address, browser, pages and time, in the hosting provider's server logs</td>
                <td>Delivering the site and keeping it secure (legitimate interest)</td>
                <td>Short-term logs, as set by the hosting provider</td>
              </tr>
              <tr>
                <td>Analytics (only if you accept)</td>
                <td>Pages viewed, enrolment steps reached, language, level and schedule chosen, device and approximate location, identifiers set by Google Analytics</td>
                <td>Understanding how the site is used (your consent, Art. 6(1)(a))</td>
                <td>2 months in Google Analytics</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The placement test runs in your browser; we do not store your answers or score. We do
          not use the data for advertising and we never sell it.
        </p>

        <h2>3. Cookies and analytics</h2>
        <p>
          The site stores your cookie choice in your browser. Google Analytics only starts after
          you click accept. Before that, analytics storage is switched off. You can change or
          withdraw your choice at any time:{' '}
          <button type="button" className="legal-link-btn" onClick={openCookieSettings}>
            open cookie settings
          </button>
          . We do not use advertising cookies. Fonts are served from our own site, not from Google.
        </p>

        <h2>4. Who receives your data</h2>
        <ul>
          <li><strong>LGI staff</strong> named by the foundation to handle applications and messages. Tutors see only the students in their own classes.</li>
          <li><strong>Netlify, Inc.</strong> (United States), which hosts the website and receives the enrolment and contact forms.</li>
          <li><strong>Google Cloud / Firebase, EU region</strong>, which hosts our student portal system. When you send the enrolment form, your name, email, phone number, chosen language, level and schedule, whether you are under 18 (but not your date of birth), and for applicants under 18 the parent or guardian's name, email and consent are also saved there, so that LGI staff can review and approve your registration. Once you are approved, your student account, classes, grades and certificates are kept there too. The database and the functions run in the EU. Google's sign-in service (Firebase Authentication) stores your User ID and password in scrambled form and cannot be limited to the EU, so it may process that data outside the EU under the safeguards described in section 5.</li>
          <li><strong>Google</strong> (Firebase: feedback, blog comments, staff sign-in; Google Analytics only with your consent).</li>
          <li>Authorities or courts, if the law requires it.</li>
        </ul>
        <p>We have contracts with these providers that limit how they may use your data.</p>

        <h2>5. Transfers outside your country</h2>
        <p>
          LGI is in Nigeria and the providers above are in the United States and other countries.
          Where the law requires safeguards for such transfers, we rely on the providers'
          certification under the EU–US Data Privacy Framework or on standard contractual clauses.
        </p>

        <h2>6. Children</h2>
        <p>
          Students under 18 may enrol only with a parent or guardian's consent, which we collect
          in the enrolment form. A parent or guardian can ask us at any time to see, correct or
          delete the child's data.
        </p>

        <h2>7. Your rights</h2>
        <p>
          You can ask us for a copy of your data, to correct it, to delete it, to limit how we use
          it, to hand it over in a usable format, and you can object to processing that rests on
          our legitimate interest. Where you gave consent, you can withdraw it at any time; this
          does not affect what happened before. Write to{' '}
          <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a> and we will answer
          within one month. You can also complain to a data protection authority: in Nigeria the
          Nigeria Data Protection Commission, in the EU the authority of your country of residence.
        </p>

        <h2>8. Security</h2>
        <p>
          The site uses HTTPS. Access to the data is limited to people who need it for their work.
          Sign-in for staff uses individual accounts.
        </p>

        <h2>9. Student portal and penpal platform</h2>
        <p>
          Section 4 explains how enrolment applications reach our student portal system. The full student
          portal and the penpal platform will have their own privacy notices, because they handle
          different data. This policy covers the public website and the enrolment form.
        </p>

        <h2>10. Changes</h2>
        <p>We will update this policy when our practices change and show the date at the top.</p>
      </div>
    </section>
  </>
)

export default Privacy
