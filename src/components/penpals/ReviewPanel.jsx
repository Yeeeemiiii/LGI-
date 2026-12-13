import React, { useCallback, useEffect, useState } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import LetterCard from './LetterCard'
import { S } from './strings'

const ms = (t) => (t && t.toMillis ? t.toMillis() : 0)

// Queue of letters in LGI review. Used by reviewers and admins. The two-person rule is enforced by the function.
const ReviewPanel = () => {
  const { uid } = usePenpalAuth()
  const [letters, setLetters] = useState(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const snap = await getDocs(query(collection(penpalDb, 'letters'), where('status', '==', 'lgi_review')))
      setLetters(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ms(a.sentAt) - ms(b.sentAt)))
    } catch (e) { setError(S.error); setLetters([]) }
  }, [])
  useEffect(() => { load() }, [load])

  const decide = async (letter, decision, reason) => {
    setBusy(true); setError(''); setMsg('')
    try { await callFn('lgiReview', { letterId: letter.id, decision, reason }); setMsg(S.staff.approvedMsg); await load() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }

  if (!letters) return <p className="pp-center">{S.loading}</p>
  return (
    <section>
      <h1>{S.staff.reviewTitle}</h1>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {msg && <div role="status" className="pp-alert pp-alert-ok">{msg}</div>}
      {letters.length === 0 && <p className="pp-soft">{S.staff.noWaiting}</p>}
      {letters.map((l) => {
        const approvals = Array.isArray(l.approvals) ? l.approvals : []
        const mine = approvals.some((a) => (a && a.uid ? a.uid : a) === uid)
        return (
          <LetterCard key={l.id} letter={l} busy={busy || mine}
            onApprove={(x) => decide(x, 'approve')} onReject={(x, r) => decide(x, 'reject', r)}
            note={mine ? S.staff.youApproved : approvals.length ? S.staff.approvalsOf(approvals.length, 2) : ''} />
        )
      })}
    </section>
  )
}

export default ReviewPanel
