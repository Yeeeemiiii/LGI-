import React, { useEffect, useState, useCallback } from 'react'
import { getAllClasses, getTutors, createClass, setClassTutor, errorText } from './portalData'

const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const EMPTY = { language: 'German', level: 'A1', term: '', tutorUid: '' }

const AdminClasses = () => {
  const [classes, setClasses] = useState(null)
  const [tutors, setTutors] = useState([])
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [f, setF] = useState(EMPTY)
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const [c, t] = await Promise.all([getAllClasses(), getTutors()])
      setClasses(c); setTutors(t); setError('')
    } catch (e) { setError('Classes could not be loaded.') }
  }, [])
  useEffect(() => { load() }, [load])

  const activeTutors = tutors.filter((t) => t.status !== 'disabled')
  const tutorName = (uid) => { const t = tutors.find((x) => x.id === uid); return t ? t.name : '(unknown)' }

  const add = async (e) => {
    e.preventDefault(); setFormErr('')
    if (!f.language.trim() || !f.tutorUid) { setFormErr('Choose a language and a tutor.'); return }
    setBusy('add')
    try { await createClass(f); setF(EMPTY); await load() } catch (x) { setFormErr(errorText(x)) }
    setBusy('')
  }

  const change = async (c, tutorUid) => {
    if (!tutorUid || tutorUid === c.tutorUid) return
    if (!window.confirm('Move ' + c.language + ' ' + c.level + ' to ' + tutorName(tutorUid) + '? Students currently active in this class move to the new tutor. Finished levels keep their old tutor.')) return
    setBusy(c.id); setError(''); setNote('')
    try {
      const out = await setClassTutor({ classId: c.id, tutorUid })
      setNote('Tutor changed. ' + out.updatedStudents + ' active student(s) moved.')
      await load()
    } catch (x) { setError(errorText(x)) }
    setBusy('')
  }

  return (
    <div>
      <h2>Classes</h2>
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {note && <p style={{ color: '#1ba415' }}>{note}</p>}
      {!classes && !error && <p>Loading...</p>}
      {classes && classes.length === 0 && <p style={{ color: '#666' }}>No classes yet.</p>}
      {classes && classes.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Language</th><th>Level</th><th>Term</th><th>Tutor</th></tr></thead>
          <tbody>
            {classes.map((c) => (
              <tr key={c.id}>
                <td>{c.language}</td><td>{c.level}</td><td>{c.term || ''}</td>
                <td>
                  <select style={box} value={c.tutorUid || ''} disabled={busy === c.id} onChange={(e) => change(c, e.target.value)}>
                    {!tutors.find((t) => t.id === c.tutorUid) && <option value={c.tutorUid || ''}>{c.tutorUid ? '(unknown)' : 'Choose...'}</option>}
                    {tutors.filter((t) => t.status !== 'disabled' || t.id === c.tutorUid).map((t) => <option key={t.id} value={t.id}>{t.name}{t.status === 'disabled' ? ' (disabled)' : ''}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h4 style={{ margin: '25px 0 5px' }}>Create a class</h4>
      <form onSubmit={add} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '10px 0 20px' }}>
        <input style={{ ...box, flex: '1 1 120px' }} placeholder="Language" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} maxLength={30} />
        <select style={box} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
        <input style={{ ...box, flex: '1 1 120px' }} placeholder="Term (e.g. 2027-spring)" value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })} maxLength={40} />
        <select style={box} value={f.tutorUid} onChange={(e) => setF({ ...f, tutorUid: e.target.value })}>
          <option value="">Tutor...</option>
          {activeTutors.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy === 'add'}>{busy === 'add' ? 'SAVING...' : 'CREATE'}</button>
        {formErr && <p style={{ color: '#be3526', width: '100%' }}>{formErr}</p>}
      </form>
    </div>
  )
}

export default AdminClasses
