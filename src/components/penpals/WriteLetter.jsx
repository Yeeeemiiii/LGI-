import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { penpalDb } from '../../firebasePenpal'
import { usePenpalAuth } from './PenpalAuthContext'
import { callFn, errorMessage } from './api'
import { fetchPairing, fetchDraft, draftId, partnerOf } from './data'
import { checkLength } from './textCount'
import { S, langName, htmlLang } from './strings'

const YORUBA_KEYS = ['ẹ', 'ọ', 'ṣ', 'Ẹ', 'Ọ', 'Ṣ', 'á', 'à', 'é', 'è', 'í', 'ì', 'ó', 'ò', 'ú', 'ù', 'ń', 'ǹ']

const WriteLetter = () => {
  const { pairId } = useParams()
  const { uid } = usePenpalAuth()
  const navigate = useNavigate()
  const [pairing, setPairing] = useState(null)
  const [body, setBody] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saveState, setSaveState] = useState('') // '', saving, saved, error
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const composing = useRef(false)   // true while a Chinese/Japanese IME is mid-composition
  const timer = useRef(null)
  const area = useRef(null)
  const lastSaved = useRef('')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const [p, d] = await Promise.all([fetchPairing(pairId), fetchDraft(pairId, uid)])
        if (!live) return
        setPairing(p)
        if (d && d.body) { setBody(d.body); lastSaved.current = d.body }
      } catch (e) { /* shown as not active below */ }
      if (live) setLoaded(true)
    })()
    return () => { live = false }
  }, [pairId, uid])

  const save = useCallback(async (text) => {
    if (text === lastSaved.current) return
    setSaveState('saving')
    try {
      // The rules allow exactly these four fields, and only for the owner.
      await setDoc(doc(penpalDb, 'drafts', draftId(pairId, uid)), { ownerUid: uid, pairId, body: text, updatedAt: serverTimestamp() })
      lastSaved.current = text
      setSaveState('saved')
    } catch (e) { setSaveState('error') }
  }, [pairId, uid])

  // Autosave about 1.5 seconds after the last key press, but never in the middle of IME composition.
  useEffect(() => {
    if (!loaded) return undefined
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { if (!composing.current) save(body) }, 1500)
    return () => clearTimeout(timer.current)
  }, [body, loaded, save])

  if (!loaded) return <p className="pp-center">{S.loading}</p>
  if (!pairing || pairing.status !== 'active') return <div className="pp-card"><p>{S.write.notActive}</p><Link to="/penpals">{S.pairing.backToList}</Link></div>

  const lang = pairing.language
  const partner = partnerOf(pairing, uid)
  const len = checkLength(body, lang)

  const insert = (ch) => {
    const el = area.current
    const start = el ? el.selectionStart : body.length
    const end = el ? el.selectionEnd : body.length
    const next = body.slice(0, start) + ch + body.slice(end)
    setBody(next)
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(start + ch.length, start + ch.length) } })
  }

  const send = async () => {
    setError('')
    if (!len.ok) return
    if (!window.confirm(S.write.confirm)) return
    setSending(true)
    try {
      await save(body)
      await callFn('submitDraft', { draftId: draftId(pairId, uid) })
      lastSaved.current = ''
      navigate(`/penpals/pairing/${pairId}`, { state: { sent: true } })
    } catch (e) { setError(errorMessage(e)) }
    setSending(false)
  }

  const hint = len.reason === 'too_short' ? S.write.tooShort(len.count, len.min, len.unit)
    : len.reason === 'too_long' ? S.write.tooLong(len.count, len.max, len.unit) : ''

  return (
    <section>
      <p><Link to={`/penpals/pairing/${pairId}`}>← {partner.name || S.pairing.backToList}</Link></p>
      <h1>{S.write.title}</h1>
      <p className="pp-soft">{langName(lang)}{partner.name ? ` · ${partner.name}` : ''}</p>
      {lang === 'yo' && (
        <div className="pp-keys" role="group" aria-label={S.write.yorubaHelper}>
          {YORUBA_KEYS.map((k) => <button key={k} type="button" className="pp-key" onClick={() => insert(k)}>{k}</button>)}
        </div>
      )}
      <textarea
        ref={area} className="pp-paper" lang={htmlLang(lang)} value={body} placeholder={S.write.placeholder}
        onChange={(e) => setBody(e.target.value)}
        onCompositionStart={() => { composing.current = true }}
        onCompositionEnd={(e) => { composing.current = false; setBody(e.target.value) }}
        rows={14} aria-label={S.write.title}
      />
      <div className="pp-write-meta">
        <span className={len.ok ? 'pp-count pp-count-ok' : 'pp-count'}>{S.write.counter(len.count, len.min, len.max, len.unit)}</span>
        <span className="pp-soft pp-small" role="status">{saveState === 'saving' ? S.write.saving : saveState === 'saved' ? S.write.saved : saveState === 'error' ? S.write.saveError : ''}</span>
      </div>
      {hint && body.trim() && <p className="pp-soft pp-small">{hint}</p>}
      {error && <div role="alert" className="pp-alert pp-alert-error">{error}</div>}
      <p className="pp-soft pp-small">{S.write.rules}</p>
      <div className="pp-actions">
        <button type="button" className="pp-btn" disabled={!len.ok || sending} onClick={send}>{sending ? S.write.sending : S.write.send}</button>
      </div>
    </section>
  )
}

export default WriteLetter
