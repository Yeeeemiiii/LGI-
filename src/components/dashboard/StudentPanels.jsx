import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getEnrollments, getResults, getCertificates, percent } from './portalData'
import StudentTests from './StudentTests'

// Student view: every level the student has ever taken (one account for life).
const StudentPanels = ({ tab, uid }) => {
  const [rows, setRows] = useState(null)
  const [certs, setCerts] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    let off = false
    ;(async () => {
      try {
        const [enrollments, certList] = await Promise.all([getEnrollments(uid), getCertificates(uid)])
        if (!off) setCerts(Object.fromEntries(certList.map((c) => [c.id, c])))
        const withResults = await Promise.all(enrollments.map(async (e) => ({ ...e, results: await getResults(uid, e.id) })))
        if (!off) setRows(withResults)
      } catch (e) {
        if (!off) setError('Your records could not be loaded. Please try again later or contact LGI.')
      }
    })()
    return () => { off = true }
  }, [uid])

  if (tab === 'tests') return <StudentTests uid={uid} />
  if (error) return <p style={{ color: '#be3526' }}>{error}</p>
  if (!rows) return <p>Loading...</p>

  if (tab === 'levels') {
    return (
      <div>
        <h2>My Levels</h2>
        {rows.length === 0 && <p style={{ color: '#666' }}>No classes yet.</p>}
        {rows.length > 0 && (
          <table className="dash-table">
            <thead><tr><th>Language</th><th>Level</th><th>Started</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>{e.language}</td><td>{e.level}</td><td>{e.startDate || ''}</td>
                  <td><span className={`status-badge ${e.status === 'completed' ? 'passed' : ''}`}>{e.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    )
  }

  if (tab === 'grades') {
    return (
      <div>
        <h2>Grades & Feedback</h2>
        {rows.every((e) => e.results.length === 0) && <p style={{ color: '#666' }}>No results yet.</p>}
        {rows.filter((e) => e.results.length > 0).map((e) => (
          <div key={e.id} style={{ marginBottom: '25px' }}>
            <h4 style={{ margin: '10px 0' }}>{e.language} {e.level}</h4>
            <table className="dash-table">
              <thead><tr><th>Task</th><th>Score</th><th>Feedback</th></tr></thead>
              <tbody>
                {e.results.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td style={{ fontWeight: 'bold' }}>{r.score}/{r.maxScore} ({percent(r)}%)</td>
                    <td>{r.feedback || (r.source === 'auto' ? 'Marked automatically' : '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    )
  }

  // certificates
  const done = rows.filter((e) => e.status === 'completed')
  return (
    <div>
      <h2>Certificates</h2>
      <p style={{ color: '#666', marginBottom: '15px' }}>Levels you have completed. LGI issues each certificate; when it is ready you can open it here and save it as a PDF.</p>
      {done.length === 0 && <p style={{ color: '#666' }}>No completed levels yet.</p>}
      {done.length > 0 && (
        <table className="dash-table">
          <thead><tr><th>Course</th><th>Completed</th><th>Certificate</th></tr></thead>
          <tbody>
            {done.map((e) => (
              <tr key={e.id}>
                <td>{e.language} {e.level}</td><td>{e.endDate || ''}</td>
                <td>{certs[e.id] ? <Link to={`/certificate/${uid}/${e.id}`} target="_blank">Open {certs[e.id].certNo}</Link> : <span style={{ color: '#777' }}>Not issued yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default StudentPanels
