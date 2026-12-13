import React, { useEffect, useState } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { Link, useParams } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import { fetchLetter, fmtDate } from './data'
import { S, htmlLang, langName } from './strings'

const LetterView = () => {
  const { id } = useParams()
  const { uid } = usePenpalAuth()
  const [letter, setLetter] = useState(undefined)
  const [note, setNote] = useState('')
  const [feedback, setFeedback] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    fetchLetter(id).then(setLetter).catch(() => setLetter(null))
    // Private teacher feedback: only the student it was written for can read it (the rules decide).
    getDocs(query(collection(penpalDb, 'feedback'), where('studentUid', '==', uid), where('letterId', '==', id)))
      .then((snap) => setFeedback(snap.docs.map((d) => d.data())))
      .catch(() => setFeedback([]))
  }, [id, uid])

  if (letter === undefined) return <p className="pp-center">{S.loading}</p>
  if (!letter) return <div className="pp-card"><p>{S.letter.notFound}</p><Link to="/penpals">{S.pairing.backToList}</Link></div>

  const mine = letter.fromUid === uid
  const lang = htmlLang(letter.language)

  const report = async () => {
    const reason = window.prompt(S.pairing.reportPrompt)
    if (!reason || reason.trim().length < 3) return
    setError('')
    try { await callFn('reportLetter', { letterId: id, reason: reason.trim() }); setNote(S.pairing.reportThanks) } catch (e) { setError(errorMessage(e)) }
  }

  return (
    <section>
      <p><Link to={`/penpals/pairing/${letter.pairId}`}>← {S.letter.back}</Link></p>
      <article className="pp-card pp-postcard">
        <div className="pp-postcard-head">
          <span className="pp-soft">{mine ? S.pairing.sent : S.pairing.received} · {langName(letter.language)}</span>
          <span className="pp-postmark-small">{mine ? (S.status[letter.status] || '') : fmtDate(letter.deliveredAt)}</span>
        </div>
        <div className="pp-letter-body" lang={lang}>{letter.body}</div>
        {mine && letter.status === 'rejected' && letter.rejectionReason && (
          <p className="pp-alert pp-alert-info">{letter.rejectionReason === 'pairing_ended' ? S.reasons.pairing_ended : letter.rejectionReason}</p>
        )}
      </article>
      {mine && feedback.length > 0 && (
        <div className="pp-card">
          <h2>{S.staff.notFeedback}</h2>
          {feedback.map((f, i) => <ul key={i}>{(f.comments || []).map((c, j) => <li key={j}>{typeof c === 'string' ? c : (c && c.text) || ''}</li>)}</ul>)}
        </div>
      )}
      {note && <div role="status" className="pp-alert pp-alert-ok">{note}</div>}
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {!mine && <button type="button" className="pp-link-btn pp-danger" onClick={report}>{S.pairing.report}</button>}
    </section>
  )
}

export default LetterView
