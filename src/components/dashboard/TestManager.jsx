import React, { useEffect, useState, useCallback } from 'react'
import { getTestsOfClasses, saveTest, setTestPublished, errorText } from './portalData'

const box = { border: '1px solid #ddd', padding: '8px', borderRadius: '5px', outline: 'none' }
const smallBtn = { width: 'auto', padding: '6px 12px', display: 'inline-block' }
const newQuestion = () => ({ text: '', options: ['', ''], correctIndex: 0 })

// Multiple-choice tests for the classes passed in (a tutor's own classes, or all classes for an admin).
// The answer key is saved on the server and cannot be read back; a saved test's questions cannot be edited,
// so create a new test instead. Marking happens on the server when a student submits.
const TestManager = ({ classes }) => {
  const [tests, setTests] = useState(null)
  const [error, setError] = useState('')
  const [classId, setClassId] = useState(classes[0] ? classes[0].id : '')
  const [title, setTitle] = useState('')
  const [questions, setQuestions] = useState([newQuestion()])
  const [publish, setPublish] = useState(false)
  const [formErr, setFormErr] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try { setTests(await getTestsOfClasses(classes.map((c) => c.id))); setError('') } catch (e) { setError('Tests could not be loaded.') }
  }, [classes])
  useEffect(() => { load() }, [load])

  const clsName = (id) => { const c = classes.find((x) => x.id === id); return c ? `${c.language} ${c.level}${c.term ? ' (' + c.term + ')' : ''}` : '' }
  const setQ = (i, patch) => setQuestions(questions.map((q, k) => (k === i ? { ...q, ...patch } : q)))
  const setOpt = (i, j, v) => setQ(i, { options: questions[i].options.map((o, k) => (k === j ? v : o)) })

  const toggle = async (t) => {
    setBusy(t.id); setError('')
    try { await setTestPublished({ testId: t.id, published: !t.published }); await load() } catch (e) { setError(errorText(e)) }
    setBusy('')
  }

  const submit = async (e) => {
    e.preventDefault(); setFormErr('')
    if (!classId) return setFormErr('Choose a class.')
    if (!title.trim()) return setFormErr('Give the test a title.')
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      if (!q.text.trim()) return setFormErr('Question ' + (i + 1) + ' has no text.')
      if (q.options.some((o) => !o.trim())) return setFormErr('Question ' + (i + 1) + ' has an empty option.')
    }
    setBusy('save')
    try {
      await saveTest({ classId, title, published: publish, questions })
      setTitle(''); setQuestions([newQuestion()]); setPublish(false)
      await load()
    } catch (x) { setFormErr(errorText(x)) }
    setBusy('')
  }

  if (classes.length === 0) return <div><h2>Tests</h2><p style={{ color: '#666' }}>You need a class before you can create a test.</p></div>

  return (
    <div>
      <h2>Tests</h2>
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!tests && !error && <p>Loading...</p>}
      {tests && tests.length === 0 && <p style={{ color: '#666' }}>No tests yet.</p>}
      {tests && tests.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Test</th><th>Class</th><th>Questions</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {tests.map((t) => (
              <tr key={t.id}>
                <td>{t.title}</td><td>{clsName(t.classId)}</td><td>{(t.questions || []).length}</td>
                <td><span className={`status-badge ${t.published ? 'passed' : ''}`}>{t.published ? 'open to students' : 'draft'}</span></td>
                <td><button className="sidebar-btn" style={smallBtn} disabled={busy === t.id} onClick={() => toggle(t)}>{t.published ? 'Close' : 'Publish'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h4 style={{ margin: '25px 0 5px' }}>Create a multiple-choice test</h4>
      <p style={{ color: '#666', fontSize: '13px' }}>Each question is worth 1 point and is marked automatically. A student can submit once. Questions cannot be changed after saving.</p>
      <form onSubmit={submit} style={{ margin: '10px 0 20px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
          <select style={box} value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>{clsName(c.id)}</option>)}
          </select>
          <input style={{ ...box, flex: '1 1 220px' }} placeholder="Test title (e.g. Unit 1 vocabulary)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </div>
        {questions.map((q, i) => (
          <div key={i} style={{ border: '1px solid #eee', borderRadius: '6px', padding: '10px', marginBottom: '10px' }}>
            <input style={{ ...box, width: '100%', marginBottom: '8px' }} placeholder={'Question ' + (i + 1)} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} maxLength={500} />
            {q.options.map((o, j) => (
              <div key={j} style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' }}>
                <input type="radio" name={'correct' + i} checked={q.correctIndex === j} onChange={() => setQ(i, { correctIndex: j })} title="Correct answer" />
                <input style={{ ...box, flex: 1 }} placeholder={'Option ' + (j + 1)} value={o} onChange={(e) => setOpt(i, j, e.target.value)} maxLength={200} />
                {q.options.length > 2 && (
                  <button type="button" className="sidebar-btn" style={{ ...smallBtn, color: '#be3526' }} onClick={() => setQ(i, { options: q.options.filter((_, k) => k !== j), correctIndex: q.correctIndex === j ? 0 : (q.correctIndex > j ? q.correctIndex - 1 : q.correctIndex) })}>x</button>
                )}
              </div>
            ))}
            <div style={{ display: 'flex', gap: '8px' }}>
              {q.options.length < 6 && <button type="button" className="sidebar-btn" style={smallBtn} onClick={() => setQ(i, { options: [...q.options, ''] })}>Add option</button>}
              {questions.length > 1 && <button type="button" className="sidebar-btn" style={{ ...smallBtn, color: '#be3526' }} onClick={() => setQuestions(questions.filter((_, k) => k !== i))}>Remove question</button>}
            </div>
            <p style={{ color: '#777', fontSize: '12px', margin: '6px 0 0' }}>The selected circle marks the correct answer.</p>
          </div>
        ))}
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {questions.length < 50 && <button type="button" className="sidebar-btn" style={smallBtn} onClick={() => setQuestions([...questions, newQuestion()])}>Add question</button>}
          <label><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Open to students now</label>
          <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy === 'save'}>{busy === 'save' ? 'SAVING...' : 'SAVE TEST'}</button>
        </div>
        {formErr && <p style={{ color: '#be3526', marginTop: '8px' }}>{formErr}</p>}
      </form>
    </div>
  )
}

export default TestManager
