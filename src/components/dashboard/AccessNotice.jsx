import React from 'react'

// Shown after an account was created or a set-password link was made.
// Normally the link went out by e-mail and there is nothing to copy. Only when no e-mail was sent is the link shown here.
const AccessNotice = ({ info, onClose }) => {
  const mailed = info.emailedTo && info.emailedTo.length > 0
  return (
    <div style={{ background: mailed ? 'rgba(70,145,71,0.1)' : 'rgba(190,53,38,0.08)', border: '1px solid ' + (mailed ? '#469147' : '#be3526'), borderRadius: '6px', padding: '15px', marginBottom: '20px' }}>
      <strong>{info.title || 'Done.'}</strong>
      <p style={{ margin: '8px 0 0', fontFamily: 'monospace', fontSize: '15px', wordBreak: 'break-all' }}>User ID: {info.userId}</p>
      {mailed && (
        <p style={{ margin: '8px 0 0', color: '#333' }}>
          A one-time link to choose a password was e-mailed to: {info.emailedTo.join(', ')}. It works once and is valid for {info.validDays} days.
        </p>
      )}
      {info.mailProblem && <p style={{ margin: '8px 0 0', color: '#be3526' }}>{info.mailProblem}</p>}
      {info.setupLink && (
        <div style={{ marginTop: '8px' }}>
          <p style={{ margin: '0 0 6px', color: '#333' }}>
            Pass this one-time link on yourself{info.minor ? ' (to the student and the parent or guardian)' : ''}. It works once and is valid for {info.validDays} days. It is shown only now:
          </p>
          <textarea readOnly value={info.setupLink} rows={3} onFocus={(e) => e.target.select()} style={{ width: '100%', fontFamily: 'monospace', fontSize: '13px', padding: '6px' }} />
        </div>
      )}
      <p style={{ margin: '10px 0', color: '#555', fontSize: '13px' }}>No password is ever sent or shown. After choosing one, they sign in at lgimpact.org/login and can change it under Account.</p>
      <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px' }} onClick={onClose}>{info.setupLink ? 'I have copied the link' : 'OK'}</button>
    </div>
  )
}

export default AccessNotice
