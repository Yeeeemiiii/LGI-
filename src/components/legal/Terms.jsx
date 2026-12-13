import React from 'react'
import { Link } from 'react-router-dom'
import Back from '../common/back/Back'
import './legal.css'

// DRAFT text, NOT yet reviewed by a lawyer. Review together with the Privacy Policy and Imprint.
// Open points to settle before relying on it: refund rules, governing law and courts,
// the final wording for the penpal programme.
const Terms = () => (
  <>
    <Back title="Terms & Conditions" />
    <section className="legal-page">
      <div className="legal-card">
        <p className="legal-updated">Last updated: 13 December 2026 (draft)</p>

        <h2>1. Who we are</h2>
        <p>
          These terms apply to the website lgimpact.org and to the services of Languages for
          Growth and Impact Foundation (LGI), Number 2, Pipeline Street, Kubwa, FCT 901101,
          Nigeria. Our contact details are in the <Link to="/imprint">Imprint</Link>.
        </p>

        <h2>2. Courses and enrolment</h2>
        <p>
          You apply for a course through the enrolment page. An application becomes a place on
          a course when LGI confirms it. Prices are shown on the <Link to="/resources">Resources</Link>{' '}
          page. Course content, dates and prices may change; a change does not affect a course
          that has already been confirmed and paid for.
        </p>

        <h2>3. Payment and refunds</h2>
        <p>
          Fees are due as stated in your confirmation. If you want to withdraw or ask for a
          refund, write to <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a> and
          we will look at your case.
        </p>

        <h2>4. Certificates</h2>
        <p>
          A certificate is issued when the learner has completed the course requirements set
          by LGI. We may withdraw a certificate that was obtained by cheating or false
          information.
        </p>

        <h2>5. Your account</h2>
        <p>
          Keep your password to yourself. You are responsible for what happens under your
          account. Tell us if you think someone else has used it.
        </p>

        <h2>6. Penpal programme</h2>
        <p>
          The penpal programme at <Link to="/penpals">lgimpact.org/penpals</Link> lets students,
          head teachers and adult members exchange letters. Every letter is checked before it is
          delivered, and we may refuse, hold or remove a letter that breaks the rules below. You
          may not share contact details, links or social media handles in a letter. Letters of
          students under 18 go through their head teacher. We may end a pairing or an account to
          protect a child or another member.
        </p>

        <h2>7. Acceptable use</h2>
        <p>
          Do not use the website to harass or deceive anyone, to share unlawful content, or to
          disturb the service or try to get into accounts that are not yours.
        </p>

        <h2>8. Content</h2>
        <p>
          Texts, images and materials on this website belong to LGI or the people who made them.
          You may use them for your own learning, but not copy or sell them without our written
          permission. You keep the rights to the letters you write.
        </p>

        <h2>9. Liability</h2>
        <p>
          We do our best to keep the website and the courses running and accurate, but we
          cannot promise that they are always available or free of errors. This does not limit
          liability that cannot be limited by law.
        </p>

        <h2>10. Changes and law</h2>
        <p>
          We may update these terms and will show the date of the latest version above. The law
          of the Federal Republic of Nigeria applies, unless mandatory rules of your country of
          residence say otherwise.
        </p>

        <h2>11. Questions</h2>
        <p>
          Write to <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a>. See also
          our <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </div>
    </section>
  </>
)

export default Terms
