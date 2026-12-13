import React, { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import { fetchPairings, partnerOf, isMinorStudent, fmtDate } from './data'
import { S, langName } from './strings'

const PairingCard = ({ pairing, uid, canAnswer, onAnswer, busy }) => {
  const partner = partnerOf(pairing, uid)
  const answered = (pairing.acceptedBy || []).includes(uid)
  const active = pairing.status === 'active'
  return (
    <article className="pp-card pp-pair">
      <div className="pp-pair-head">
        <span className="pp-stamp" aria-hidden="true">{(partner.country || '✉').slice(0, 3)}</span>
        <div>
          <h3>{active || pairing.status === 'ended' ? (partner.name || 'Your penpal') : 'A new penpal'}</h3>
          <p className="pp-soft">{langName(pairing.language)}{partner.country ? ` · ${partner.country}` : ''}{pairing.activatedAt ? ` · since ${fmtDate(pairing.activatedAt)}` : ''}</p>
        </div>
      </div>
      {pairing.status === 'requested' && !answered && canAnswer && (
        <div className="pp-actions">
          <button type="button" className="pp-btn" disabled={busy} onClick={() => onAnswer(pairing.id, true)}>{S.pairing.accept}</button>
          <button type="button" className="pp-btn pp-btn-outline" disabled={busy} onClick={() => onAnswer(pairing.id, false)}>{S.pairing.decline}</button>
        </div>
      )}
      {pairing.status === 'requested' && !answered && !canAnswer && <p className="pp-soft">{S.home.teacherAnswers}</p>}
      {pairing.status === 'requested' && answered && <p className="pp-soft">{S.home.waiting}</p>}
      {(active || pairing.status === 'ended') && (
        <div className="pp-actions"><Link className="pp-btn pp-btn-outline" to={`/penpals/pairing/${pairing.id}`}>{active ? S.pairing.letters : S.home.ended}</Link></div>
      )}
    </article>
  )
}

const PenpalHome = () => {
  const { uid, role, profile } = usePenpalAuth()
  const [pairings, setPairings] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setPairings(await fetchPairings(uid)) } catch (e) { setError(S.error) }
  }, [uid])
  useEffect(() => { load() }, [load])

  if (role === 'admin' || role === 'reviewer' || role === 'teacher') return <Navigate to="/penpals/staff" replace />

  const answer = async (pairId, accept) => {
    setBusy(true); setError('')
    try { await callFn('respondToPairing', { pairId, accept }); await load() } catch (e) { setError(errorMessage(e)) }
    setBusy(false)
  }
  const minor = isMinorStudent(role, profile)

  if (!pairings) return <p className="pp-center">{error || S.loading}</p>
  const needs = pairings.filter((p) => p.status === 'requested' && !(p.acceptedBy || []).includes(uid))
  const waiting = pairings.filter((p) => p.status === 'requested' && (p.acceptedBy || []).includes(uid))
  const active = pairings.filter((p) => p.status === 'active')
  const ended = pairings.filter((p) => p.status === 'ended')

  return (
    <section>
      <h1>{S.home.title}</h1>
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      {needs.length > 0 && <><h2>{S.home.needsAnswer}</h2>{needs.map((p) => <PairingCard key={p.id} pairing={p} uid={uid} canAnswer={!minor} onAnswer={answer} busy={busy} />)}</>}
      {waiting.length > 0 && <><h2>{S.home.waiting}</h2>{waiting.map((p) => <PairingCard key={p.id} pairing={p} uid={uid} canAnswer={!minor} onAnswer={answer} busy={busy} />)}</>}
      {active.length > 0 && <><h2>{S.home.active}</h2>{active.map((p) => <PairingCard key={p.id} pairing={p} uid={uid} canAnswer={!minor} onAnswer={answer} busy={busy} />)}</>}
      {pairings.length === 0 && (
        <div className="pp-card">
          <p>{S.home.empty}</p>
          {minor ? <p className="pp-soft">{S.home.teacherChooses}</p> : <Link className="pp-btn" to="/penpals/find">{S.home.findCta}</Link>}
        </div>
      )}
      {ended.length > 0 && <><h2>{S.home.ended}</h2>{ended.map((p) => <PairingCard key={p.id} pairing={p} uid={uid} canAnswer={false} onAnswer={answer} busy={busy} />)}</>}
    </section>
  )
}

export default PenpalHome
