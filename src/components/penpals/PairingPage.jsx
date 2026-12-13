import React, { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import { fetchPairing, fetchLetters, fetchDraft, partnerOf, fmtDate } from './data'
import { S, langName, htmlLang } from './strings'

const PairingPage = () => {
  const { pairId } = useParams()
  const { uid } = usePenpalAuth()
  const [pairing, setPairing] = useState(null)
  const [letters, setLetters] = useState([])
  const [hasDraft, setHasDraft] = useState(false)
  const [state, setState] = useState('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const p = await fetchPairing(pairId)
      if (!p) { setState('missing'); return }
      setPairing(p)
      const [ls, draft] = await Promise.all([fetchLetters(uid, pairId), fetchDraft(pairId, uid)])
      setLetters(ls)
      setHasDraft(Boolean(draft && draft.body))
      setState('ready')
    } catch (e) { setState('missing') }
  }, [pairId, uid])
  useEffect(() => { load() }, [load])

  if (state === 'loading') return <p className="pp-center">{S.loading}</p>
  if (state === 'missing' || !pairing) return <div className="pp-card"><p>{S.letter.notFound}</p><Link to="/penpals">{S.pairing.backToList}</Link></div>

  const partner = partnerOf(pairing, uid)
  const active = pairing.status === 'active'

  const end = async () => {
    if (!window.confirm(S.pairing.endConfirm)) return
    const block = window.confirm(S.pairing.block + '?')
    setBusy(true); setError('')
    try { await callFn('endPairing', { pairId, block }); await load() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }

  return (
    <section>
      <p><Link to="/penpals">← {S.pairing.backToList}</Link></p>
      <div className="pp-card pp-pair">
        <div className="pp-pair-head">
          <span className="pp-stamp" aria-hidden="true">{(partner.country || '✉').slice(0, 3)}</span>
          <div>
            <h1>{partner.name || 'Your penpal'}</h1>
            <p className="pp-soft">{langName(pairing.language)}{partner.country ? ` · ${partner.country}` : ''}</p>
          </div>
        </div>
        {partner.intro && <p lang={htmlLang(pairing.language)}>{partner.intro}</p>}
        {active ? (
          <div className="pp-actions">
            <Link className="pp-btn" to={`/penpals/write/${pairId}`}>{hasDraft ? S.pairing.continueDraft : S.pairing.write}</Link>
          </div>
        ) : <p className="pp-soft">{pairing.status === 'ended' ? S.write.ended : S.write.notActive}</p>}
      </div>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      <h2>{S.pairing.letters}</h2>
      {letters.length === 0 && <p className="pp-soft">{S.pairing.none}</p>}
      {letters.map((l) => (
        <Link key={l.id} to={`/penpals/letter/${l.id}`} className="pp-card pp-letter-row">
          <span className={`pp-badge ${l.mine ? 'pp-badge-sent' : 'pp-badge-recv'}`}>{l.mine ? S.pairing.sent : S.pairing.received}</span>
          <span className="pp-soft">{fmtDate(l.mine ? l.sentAt : l.deliveredAt)}</span>
          {l.mine && <span className="pp-status">{S.status[l.status] || l.status}</span>}
        </Link>
      ))}
      {active && <div className="pp-actions"><button type="button" className="pp-link-btn pp-danger" disabled={busy} onClick={end}>{S.pairing.endButton}</button></div>}
    </section>
  )
}

export default PairingPage
