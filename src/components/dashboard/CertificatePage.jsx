import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { getCertificate } from './portalData'

const css = `
.cert-wrap { background: #f8f8f8; min-height: 100vh; padding: 30px 15px; }
.cert-actions { max-width: 1000px; margin: 0 auto 15px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.cert-actions button { background: #be3526; color: #fff; border: 0; padding: 10px 18px; border-radius: 4px; cursor: pointer; font-weight: 700; }
.cert-paper { max-width: 1000px; margin: 0 auto; background: #fff; border: 12px double #469147; padding: 40px 50px; text-align: center; box-shadow: 0 2px 12px rgba(0,0,0,.12); }
.cert-paper img { height: 70px; }
.cert-org { letter-spacing: 2px; text-transform: uppercase; color: #469147; font-weight: 700; margin-top: 8px; }
.cert-title { font-size: 40px; margin: 22px 0 6px; color: #be3526; }
.cert-small { color: #555; font-size: 16px; margin: 6px 0; }
.cert-name { font-size: 38px; font-weight: 800; margin: 14px 0; color: #222; border-bottom: 2px solid #ddd; display: inline-block; padding: 0 30px 6px; }
.cert-course { font-size: 28px; font-weight: 700; margin: 10px 0; color: #222; }
.cert-foot { display: flex; justify-content: space-between; margin-top: 40px; color: #555; font-size: 14px; text-align: left; }
@media screen and (max-width: 1024px) { .cert-paper { padding: 30px 30px; } .cert-title { font-size: 34px; } .cert-name { font-size: 32px; } }
@media screen and (max-width: 820px) { .cert-wrap { padding: 20px 12px; } .cert-paper { border-width: 10px; padding: 26px 22px; } .cert-title { font-size: 30px; } .cert-name { font-size: 28px; } .cert-course { font-size: 24px; } }
@media screen and (max-width: 768px) { .cert-paper { padding: 22px 16px; } .cert-title { font-size: 26px; } .cert-name { font-size: 24px; padding: 0 12px 6px; word-break: break-word; } .cert-course { font-size: 20px; } .cert-small { font-size: 15px; } .cert-foot { flex-direction: column; gap: 6px; text-align: center; font-size: 13px; } }
@media screen and (max-width: 412px) { .cert-paper { border-width: 8px; padding: 18px 12px; } .cert-paper img { height: 56px; } .cert-title { font-size: 22px; } .cert-name { font-size: 21px; } .cert-course { font-size: 18px; } .cert-actions button { width: 100%; } }
@media screen and (max-width: 390px) { .cert-wrap { padding: 12px 8px; } .cert-title { font-size: 20px; } .cert-name { font-size: 19px; } .cert-org { font-size: 13px; letter-spacing: 1px; } .cert-small { font-size: 14px; } }
@page { size: A4 landscape; margin: 10mm; }
@media print {
  header, footer, nav, .no-print { display: none !important; }
  .cert-wrap { background: #fff; padding: 0; min-height: 0; }
  .cert-paper { box-shadow: none; max-width: none; }
}
`

const fmt = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? (iso || '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Printable certificate: use "Print / Save as PDF" in the browser. Shows the full name (the one place the surname appears).
const CertificatePage = () => {
  const { uid, id } = useParams()
  const [cert, setCert] = useState(undefined)   // undefined = loading, null = not found

  useEffect(() => {
    let off = false
    getCertificate(uid, id).then((c) => { if (!off) setCert(c) }).catch(() => { if (!off) setCert(null) })
    return () => { off = true }
  }, [uid, id])

  if (cert === undefined) return <div className="cert-wrap"><p style={{ textAlign: 'center' }}>Loading...</p></div>
  if (!cert) {
    return (
      <div className="cert-wrap">
        <p style={{ textAlign: 'center' }}>This certificate could not be found, or you do not have access to it.</p>
        <p style={{ textAlign: 'center' }}><Link to="/dashboard">Back to the portal</Link></p>
      </div>
    )
  }

  return (
    <div className="cert-wrap">
      <style>{css}</style>
      <div className="cert-actions no-print">
        <button onClick={() => window.print()}>Print / Save as PDF</button>
        <Link to="/dashboard">Back to the portal</Link>
      </div>
      <div className="cert-paper">
        <img src="/logo192.png" alt="LGI logo" />
        <div className="cert-org">Languages for Growth and Impact</div>
        <h1 className="cert-title">Certificate of Completion</h1>
        <p className="cert-small">This is to certify that</p>
        <div className="cert-name">{cert.firstName} {cert.lastName}</div>
        <p className="cert-small">has successfully completed the course</p>
        <div className="cert-course">{cert.language} · Level {cert.level}</div>
        <p className="cert-small">Completed on {fmt(cert.completionDate)}</p>
        <div className="cert-foot">
          <span>Certificate no. {cert.certNo}</span>
          <span>Issued by LGI administration · lgimpact.org</span>
        </div>
      </div>
    </div>
  )
}

export default CertificatePage
