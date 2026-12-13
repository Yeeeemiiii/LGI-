import React, { useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { callFn, errorMessage } from './api'
import { fmtDate } from './data'
import { S, htmlLang, langName } from './strings'

const nameOf = async (uid) => {
  try {
    const snap = await getDoc(doc(penpalDb, 'users', uid))
    if (!snap.exists()) return uid
    const u = snap.data()
    return `${u.displayName || uid} (${u.role}${u.schoolId ? ', school ' + u.schoolId : ''}${u.country ? ', ' + u.country : ''})`
  } catch (e) { return uid }
}

// One open report for the admin: the reason, the reported letter, who is involved, and the actions.
const ReportCard = ({ report, onChanged }) => {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && !detail) {
      try {
        const lSnap = await getDoc(doc(penpalDb, 'letters', report.letterId))
        const letter = lSnap.exists() ? lSnap.data() : null
        const pSnap = report.pairId ? await getDoc(doc(penpalDb, 'pairings', report.pairId)) : null
        const [reporter, sender, recipient] = await Promise.all([
          nameOf(report.reporterUid),
          letter ? nameOf(letter.fromUid) : '',
          letter ? nameOf(letter.toUid) : ''
        ])
        setDetail({ letter, pairing: pSnap && pSnap.exists() ? pSnap.data() : null, reporter, sender, recipient })
      } catch (e) { setError(S.error) }
    }
  }

  const act = async (fn) => {
    setBusy(true); setError('')
    try { await fn(); await onChanged() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }
  const resolve = () => act(() => callFn('resolveReport', { reportId: report.id, note: note.trim() || undefined }))
  const endAndBlock = () => {
    if (!window.confirm(S.staff.blockConfirm)) return
    return act(async () => {
      await callFn('endPairing', { pairId: report.pairId, block: true })
      await callFn('resolveReport', { reportId: report.id, note: (note.trim() ? note.trim() + ' — ' : '') + 'pairing ended and blocked' })
    })
  }

  return (
    <article className="pp-card">
      <p><strong>{fmtDate(report.createdAt)}</strong> · {S.staff.reasonLabel}:</p>
      <p>{report.reason}</p>
      <button type="button" className="pp-btn pp-btn-outline" onClick={toggle}>{open ? S.staff.hideDetails : S.staff.showDetails}</button>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {open && !detail && !error && <p className="pp-soft">{S.loading}</p>}
      {open && detail && (
        <div>
          <p className="pp-small pp-soft">
            {S.staff.reportedBy}: {detail.reporter}<br />
            {S.staff.writer}: {detail.sender}<br />
            {S.staff.receiver}: {detail.recipient}
          </p>
          {detail.letter ? (
            <div className="pp-postcard pp-card">
              <div className="pp-postcard-head"><span className="pp-soft">{langName(detail.letter.language)} · {fmtDate(detail.letter.sentAt)} · {S.status[detail.letter.status] || detail.letter.status}</span></div>
              <div className="pp-letter-body" lang={htmlLang(detail.letter.language)}>{detail.letter.body}</div>
            </div>
          ) : <p className="pp-soft">{S.letter.notFound}</p>}
          <div className="pp-field">
            <label htmlFor={`n-${report.id}`}>{S.staff.noteLabel}</label>
            <input id={`n-${report.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </div>
          <div className="pp-actions">
            <button type="button" className="pp-btn" disabled={busy} onClick={resolve}>{S.staff.markHandled}</button>
            {report.pairId && detail.pairing && detail.pairing.status !== 'ended' && (
              <button type="button" className="pp-btn pp-btn-outline" disabled={busy} onClick={endAndBlock}>{S.staff.endBlock}</button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

export default ReportCard
