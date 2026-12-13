import React, { useState } from 'react'
import { usePenpalAuth } from './PenpalAuthContext'
import { S } from './strings'

const PenpalAccount = () => {
  const { changePassword, profile } = usePenpalAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setMsg(null)
    if (next.length < 8) { setMsg({ type: 'error', text: S.account.tooShort }); return }
    setBusy(true)
    try {
      await changePassword(current, next)
      setCurrent(''); setNext('')
      setMsg({ type: 'ok', text: S.account.saved })
    } catch (err) {
      const wrong = err && (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password')
      setMsg({ type: 'error', text: wrong ? S.account.wrong : S.account.failed })
    }
    setBusy(false)
  }

  return (
    <section>
      <h1>{S.account.title}</h1>
      {profile && profile.displayName && <p className="pp-soft">{profile.displayName}</p>}
      <div className="pp-card pp-narrow">
        <h2>{S.account.changePassword}</h2>
        {msg && <div role={msg.type === 'error' ? 'alert' : 'status'} className={`pp-alert ${msg.type === 'error' ? 'pp-alert-error' : 'pp-alert-ok'}`}>{msg.text}</div>}
        <form onSubmit={submit}>
          <div className="pp-field"><label htmlFor="pp-cur">{S.account.current}</label>
            <input id="pp-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></div>
          <div className="pp-field"><label htmlFor="pp-new">{S.account.next}</label>
            <input id="pp-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></div>
          <button type="submit" className="pp-btn" disabled={busy}>{S.account.save}</button>
        </form>
      </div>
    </section>
  )
}

export default PenpalAccount
