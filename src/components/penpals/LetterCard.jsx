import React, { useState } from 'react'
import { S, htmlLang, langName } from './strings'
import { fmtDate } from './data'

// A letter waiting for a decision. Shows the text and any flags; the parent supplies what happens on approve or reject.
const LetterCard = ({ letter, onApprove, onReject, busy, extra, note }) => {
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const flags = Array.isArray(letter.flags) ? letter.flags : []
  return (
    <article className="pp-card pp-postcard">
      <div className="pp-postcard-head">
        <span className="pp-soft">{langName(letter.language)} · {fmtDate(letter.sentAt)} · {letter.length}</span>
        {letter.reviewMode && <span className="pp-badge pp-badge-sent">{letter.reviewMode}</span>}
      </div>
      {flags.length > 0 && (
        <div className="pp-alert pp-alert-info"><strong>{S.staff.flagsTitle}:</strong> {flags.map((f) => f.type).join(', ')}</div>
      )}
      <div className="pp-letter-body" lang={htmlLang(letter.language)}>{letter.body}</div>
      {extra}
      {note && <p className="pp-soft pp-small">{note}</p>}
      <div className="pp-actions">
        <button type="button" className="pp-btn" disabled={busy} onClick={() => onApprove(letter)}>{S.staff.approve}</button>
        <button type="button" className="pp-btn pp-btn-outline" disabled={busy} onClick={() => setRejecting(true)}>{S.staff.reject}</button>
      </div>
      {rejecting && (
        <div className="pp-field">
          <label htmlFor={`r-${letter.id}`}>{S.staff.rejectReason}</label>
          <input id={`r-${letter.id}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          <button type="button" className="pp-btn" disabled={busy || reason.trim().length < 3} onClick={() => onReject(letter, reason.trim())}>{S.staff.reject}</button>
        </div>
      )}
    </article>
  )
}

export default LetterCard
