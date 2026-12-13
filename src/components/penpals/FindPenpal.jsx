import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import { fetchOpenRequests, isMinorStudent } from './data'
import { S, LANGUAGES, langName } from './strings'

const FindPenpal = () => {
  const { uid, role, profile } = usePenpalAuth()
  const first = profile && Array.isArray(profile.languagesLearning) && profile.languagesLearning[0]
  const [language, setLanguage] = useState(first || 'en')
  const [open, setOpen] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [matched, setMatched] = useState(false)

  const load = useCallback(async () => {
    try { setOpen(await fetchOpenRequests(uid)) } catch (e) { setOpen([]) }
  }, [uid])
  useEffect(() => { load() }, [load])

  if (isMinorStudent(role, profile)) {
    return <section><h1>{S.find.title}</h1><div className="pp-card"><p>{S.find.minor}</p></div></section>
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(''); setMessage(''); setMatched(false)
    try {
      const r = await callFn('requestPenpal', { language })
      if (r.matched) setMatched(true); else setMessage(S.find.waitingNote)
      await load()
    } catch (err) { setError(errorMessage(err)) }
    setBusy(false)
  }

  return (
    <section>
      <h1>{S.find.title}</h1>
      <div className="pp-card">
        <p>{S.find.intro}</p>
        <form onSubmit={submit} className="pp-inline-form">
          <div className="pp-field">
            <label htmlFor="pp-lang">{S.find.language}</label>
            <select id="pp-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </select>
          </div>
          <button type="submit" className="pp-btn" disabled={busy}>{busy ? S.find.busy : S.find.button}</button>
        </form>
        {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
        {matched && <div role="status" className="pp-alert pp-alert-ok">{S.find.matched} <Link to="/penpals">{S.nav.home}</Link></div>}
        {message && <div role="status" className="pp-alert pp-alert-info">{message}</div>}
        <p className="pp-soft pp-small">{S.find.safety}</p>
      </div>
      <h2>{S.find.openRequests}</h2>
      {open && open.length === 0 && <p className="pp-soft">{S.find.noOpen}</p>}
      {open && open.map((r) => <div key={r.id} className="pp-card pp-slim">{langName(r.language)}</div>)}
    </section>
  )
}

export default FindPenpal
