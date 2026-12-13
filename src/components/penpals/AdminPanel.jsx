import React, { useCallback, useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, setDoc, query, where } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { callFn, errorMessage } from './api'
import ReviewPanel from './ReviewPanel'
import ReportCard from './ReportCard'
import { S } from './strings'

const TABS = ['letters', 'reports', 'accounts', 'schools', 'settings']
const LABEL = { letters: S.staff.tabLetters, reports: S.staff.tabReports, accounts: S.staff.tabAccounts, schools: S.staff.tabSchools, settings: S.staff.tabSettings }

const AdminPanel = () => {
  const [tab, setTab] = useState('letters')
  const [schools, setSchools] = useState([])
  const [reports, setReports] = useState([])
  const [settings, setSettings] = useState({})
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState('')
  const [school, setSchool] = useState({ id: '', name: '' })
  const [person, setPerson] = useState({ email: '', displayName: '', schoolId: '', country: '' })
  const [rev, setRev] = useState({ email: '', displayName: '' })
  const [resend, setResend] = useState('')

  const load = useCallback(async () => {
    try {
      const [sc, rp, st] = await Promise.all([
        getDocs(collection(penpalDb, 'schools')),
        getDocs(query(collection(penpalDb, 'reports'), where('status', '==', 'open'))),
        getDoc(doc(penpalDb, 'settings', 'platform'))
      ])
      setSchools(sc.docs.map((d) => ({ id: d.id, ...d.data() })))
      setReports(rp.docs.map((d) => ({ id: d.id, ...d.data() })))
      setSettings(st.exists() ? st.data() : {})
    } catch (e) { setError(S.error) }
  }, [])
  useEffect(() => { load() }, [load])

  const run = async (fn) => {
    setBusy(true); setError(''); setMsg(''); setLink('')
    try { await fn(); await load() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }
  const addSchool = (e) => {
    e.preventDefault()
    run(async () => {
      const id = school.id.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
      if (!id || !school.name.trim()) return
      await setDoc(doc(penpalDb, 'schools', id), { name: school.name.trim(), approved: true, teacherUids: [] })
      setSchool({ id: '', name: '' }); setMsg(S.staff.settingsSaved)
    })
  }
  const addPerson = (kind) => (e) => {
    e.preventDefault()
    run(async () => {
      const r = kind === 'teacher'
        ? await callFn('createTeacher', { email: person.email, displayName: person.displayName, schoolId: person.schoolId, country: person.country })
        : await callFn('createReviewer', { email: rev.email, displayName: rev.displayName })
      if (r.setupLink) setLink(r.setupLink)
      else if (r.emailed) setMsg(S.staff.mailSent(kind === 'teacher' ? person.email : rev.email))
      if (kind === 'teacher') setPerson({ email: '', displayName: '', schoolId: person.schoolId, country: person.country })
      else setRev({ email: '', displayName: '' })
      if (!r.emailed) setMsg(S.staff.settingsSaved)
    })
  }
  const sendAgain = (e) => {
    e.preventDefault()
    run(async () => {
      const r = await callFn('resendSetupLink', { email: resend })
      if (r.setupLink) setLink(r.setupLink); else setMsg(S.staff.mailSent(resend))
      setResend('')
    })
  }
  const toggle = (key, text) => run(async () => {
    if (!window.confirm(text)) return
    await setDoc(doc(penpalDb, 'settings', 'platform'), { ...settings, [key]: !settings[key] })
    setMsg(S.staff.settingsSaved)
  })

  return (
    <section>
      <h1>{S.staff.adminTitle}</h1>
      <div className="pp-actions" role="tablist">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`pp-btn ${tab === t ? '' : 'pp-btn-outline'}`} onClick={() => setTab(t)}>{LABEL[t]}</button>)}
      </div>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {msg && <div role="status" className="pp-alert pp-alert-ok">{msg}</div>}
      {link && <div role="status" className="pp-alert pp-alert-info">{S.staff.setupLink}<br /><code style={{ overflowWrap: 'anywhere' }}>{link}</code></div>}

      {tab === 'letters' && <ReviewPanel />}

      {tab === 'reports' && (
        <>
          <h2>{S.staff.tabReports}</h2>
          {reports.length === 0 && <p className="pp-soft">{S.staff.reportsNone}</p>}
          {reports.map((r) => <ReportCard key={r.id} report={r} onChanged={load} />)}
        </>
      )}

      {tab === 'accounts' && (
        <>
          <h2>{S.staff.newTeacher}</h2>
          <form className="pp-card" onSubmit={addPerson('teacher')}>
            <div className="pp-field"><label htmlFor="p-e">{S.staff.email}</label><input id="p-e" type="email" required value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} /></div>
            <div className="pp-field"><label htmlFor="p-n">{S.staff.fullName}</label><input id="p-n" required value={person.displayName} onChange={(e) => setPerson({ ...person, displayName: e.target.value })} /></div>
            <div className="pp-field"><label htmlFor="p-s">{S.staff.school}</label>
              <select id="p-s" required value={person.schoolId} onChange={(e) => setPerson({ ...person, schoolId: e.target.value })}>
                <option value="">...</option>{schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></div>
            <div className="pp-field"><label htmlFor="p-c">{S.staff.country}</label><input id="p-c" required value={person.country} onChange={(e) => setPerson({ ...person, country: e.target.value })} /></div>
            <button type="submit" className="pp-btn" disabled={busy}>{S.staff.createTeacher}</button>
          </form>
          <h2>{S.staff.newReviewer}</h2>
          <form className="pp-card" onSubmit={addPerson('reviewer')}>
            <div className="pp-field"><label htmlFor="r-e">{S.staff.email}</label><input id="r-e" type="email" required value={rev.email} onChange={(e) => setRev({ ...rev, email: e.target.value })} /></div>
            <div className="pp-field"><label htmlFor="r-n">{S.staff.fullName}</label><input id="r-n" required value={rev.displayName} onChange={(e) => setRev({ ...rev, displayName: e.target.value })} /></div>
            <button type="submit" className="pp-btn" disabled={busy}>{S.staff.createReviewer}</button>
          </form>
          <h2>{S.staff.resendTitle}</h2>
          <form className="pp-card" onSubmit={sendAgain}>
            <p className="pp-soft pp-small">{S.staff.resendHint}</p>
            <div className="pp-field"><label htmlFor="rs-e">{S.staff.email}</label><input id="rs-e" type="email" required value={resend} onChange={(e) => setResend(e.target.value)} /></div>
            <button type="submit" className="pp-btn" disabled={busy}>{S.staff.resendButton}</button>
          </form>
        </>
      )}

      {tab === 'schools' && (
        <>
          <h2>{S.staff.tabSchools}</h2>
          {schools.length === 0 && <p className="pp-soft">{S.staff.schoolsNone}</p>}
          {schools.map((s) => <div key={s.id} className="pp-card pp-slim"><strong>{s.name}</strong> <span className="pp-soft">({s.id})</span></div>)}
          <form className="pp-card" onSubmit={addSchool}>
            <div className="pp-field"><label htmlFor="sc-n">{S.staff.schoolName}</label><input id="sc-n" required value={school.name} onChange={(e) => setSchool({ ...school, name: e.target.value })} /></div>
            <div className="pp-field"><label htmlFor="sc-i">{S.staff.schoolId}</label><input id="sc-i" required value={school.id} onChange={(e) => setSchool({ ...school, id: e.target.value })} /></div>
            <button type="submit" className="pp-btn" disabled={busy}>{S.staff.addSchool}</button>
          </form>
        </>
      )}

      {tab === 'settings' && (
        <div className="pp-card">
          <h2>{S.staff.tabSettings}</h2>
          <p><label><input type="checkbox" checked={settings.paused === true} onChange={() => toggle('paused', S.staff.pausedLabel + '?')} /> {S.staff.pausedLabel}</label></p>
          <p><label><input type="checkbox" checked={settings.testMode === true} onChange={() => toggle('testMode', S.staff.testLabel + '?')} /> {S.staff.testLabel}</label></p>
        </div>
      )}
    </section>
  )
}

export default AdminPanel
