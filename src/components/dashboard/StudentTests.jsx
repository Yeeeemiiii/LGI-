import React, { useEffect, useState, useCallback } from 'react'
import { getStudentTests, submitTest, errorText } from './portalData'

// Tests the student can take now (published, class still active). Marking happens on the server.
const StudentTests = ({ uid }) => {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [active, setActive] = useState(null)   // the test being taken
  const [answers, setAnswers] = useState([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const load = useCallback(async () => {
    try { setData(await getStudentTests(uid)); setError('') } catch (e) { setError('Your tests could not be loaded.') }
  }, [uid])
  useEffect(() => { load() }, [load])

  const start = (t) => { setActive(t); setAnswers(t.questions.map(() => null)); setResult(null); setError('') }

  const submit = async (e) => {
    e.preventDefault()
    if (answers.some((a) => a === null)) { setError('Please answer every question.'); return }
    if (!window.confirm('Submit your answers? You can take this test only once.')) return
    setBusy(true); setError('')
    try {
      const out = await submitTest({ testId: active.id, answers })
      setResult({ title: active.title, ...out })
      setActive(null)
      await load()
    } catch (x) { setError(errorText(x)) }
    setBusy(false)
  }

  if (result) {
    return (
      <div>
        <h2>Tests</h2>
        <div style={{ background: 'rgba(70,145,71,0.1)', border: '1px solid #469147', borderRadius: '6px', padding: '15px', marginBottom: '20px' }}>
          <strong>{result.title}: you scored {result.score} out of {result.maxScore}.</strong>
          <p style={{ margin: '6px 0 0', color: '#555' }}>The result is saved under Grades & Feedback.</p>
        </div>
        <button className="sidebar-btn" style={{ width: 'auto' }} onClick={() => setResult(null)}>Back to tests</button>
      </div>
    )
  }

  if (active) {
    return (
      <div>
        <h2>{active.title}</h2>
        {error && <p style={{ color: '#be3526' }}>{error}</p>}
        <form onSubmit={submit}>
          {active.questions.map((q, i) => (
            <fieldset key={i} style={{ border: '1px solid #eee', borderRadius: '6px', padding: '12px', marginBottom: '12px' }}>
              <legend style={{ fontWeight: 600, padding: '0 6px' }}>{i + 1}. {q.text}</legend>
              {q.options.map((o, j) => (
                <label key={j} style={{ display: 'block', margin: '6px 0' }}>
                  <input type="radio" name={'q' + i} checked={answers[i] === j} onChange={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))} /> {o}
                </label>
              ))}
            </fieldset>
          ))}
          <button type="submit" className="primary-btn" style={{ background: '#be3526', color: '#fff' }} disabled={busy}>{busy ? 'SUBMITTING...' : 'SUBMIT ANSWERS'}</button>{' '}
          <button type="button" className="sidebar-btn" style={{ width: 'auto', display: 'inline-block' }} onClick={() => setActive(null)} disabled={busy}>Cancel</button>
        </form>
      </div>
    )
  }

  const subFor = (t) => data && data.submissions.find((s) => s.testId === t.id)
  return (
    <div>
      <h2>Tests</h2>
      {error && <p style={{ color: '#be3526' }}>{error}</p>}
      {!data && !error && <p>Loading...</p>}
      {data && data.tests.length === 0 && <p style={{ color: '#666' }}>No tests are open for you right now.</p>}
      {data && data.tests.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Test</th><th>Questions</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {data.tests.map((t) => {
              const sub = subFor(t)
              return (
                <tr key={t.id}>
                  <td>{t.title}</td><td>{t.questions.length}</td>
                  <td>{sub ? <span className="status-badge passed">Done: {sub.score}/{sub.maxScore}</span> : <span className="status-badge">Open</span>}</td>
                  <td>{!sub && <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px', display: 'inline-block' }} onClick={() => start(t)}>Start</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default StudentTests
