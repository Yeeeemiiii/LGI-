import React from 'react'
import Back from '../common/back/Back'
import './legal.css'

// DRAFT text, reviewed by the owner but NOT yet by a lawyer.
// Before this goes live: confirm the open points in the "LGI legal pages draft"
// document (tax number, phone numbers, lawyer review).
const Imprint = () => (
  <>
    <Back title="Imprint" />
    <section className="legal-page">
      <div className="legal-card">
        <h2>Provider of this website</h2>
        <p>
          Languages for Growth and Impact Foundation (LGI)<br />
          Number 2, Pipeline Street, Kubwa, FCT 901101, Nigeria
        </p>

        <h2>Legal form and registration</h2>
        <p>
          Incorporated Trustees, a registered corporate body in the Federal Republic of
          Nigeria. Registered with the Corporate Affairs Commission (CAC), Abuja, on
          7 September 2024. Registration (IT) number: 7905175.
        </p>

        <h2>Represented by</h2>
        <p>The Board of Trustees. Contact person for the Board: Faith Olayiwola, Trustee and Secretary.</p>

        <h2>Contact</h2>
        <p>
          Email: <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a><br />
          Phone (Nigeria): <a href="tel:+2348087553639">+234 808 755 3639</a><br />
          Phone (Germany): <a href="tel:+4915123853731">+49 151 2385 3731</a>
        </p>

        <h2>Responsible for content</h2>
        <p>(journalistic and editorial content such as blog posts)</p>
        <p>Faith Olayiwola, address as above.</p>

        <h2>Privacy contact</h2>
        <p>
          Yemi Oluwaloseyi, <a href="mailto:info@lgifoundation.org">info@lgifoundation.org</a>.
          See the <a href="/privacy">Privacy Policy</a> for how to ask for access to, or
          deletion of, your data.
        </p>

        <h2>Liability for links</h2>
        <p>
          This website links to other sites, such as social media pages. LGI has no control
          over their content and is not responsible for it. If you find unlawful content
          behind a link, please tell us and we will remove the link.
        </p>
      </div>
    </section>
  </>
)

export default Imprint
