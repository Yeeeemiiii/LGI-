import React from 'react'

// Shown once after an account is created or a password is reset. The password is not stored anywhere readable.
const Credentials = ({ info, sendTo, onClose }) => (
  <div style={{ background: 'rgba(70,145,71,0.1)', border: '1px solid #469147', borderRadius: '6px', padding: '15px', marginBottom: '20px' }}>
    <strong>{info.title || 'Done.'} Copy these now: the password is shown only once.</strong>
    <p style={{ margin: '10px 0 0', fontFamily: 'monospace', fontSize: '15px', wordBreak: 'break-all' }}>
      User ID: {info.userId}<br />Password: {info.password}
    </p>
    {sendTo ? <p style={{ color: '#555', fontSize: '13px', margin: '8px 0 0' }}>Send to: {sendTo}</p> : null}
    <p style={{ color: '#555', fontSize: '13px', margin: '8px 0' }}>
      Pass these on securely{info.minor ? ' to the student and to the parent or guardian' : ''}. They sign in at lgimpact.org/login and can change the password under Account.
    </p>
    <button className="sidebar-btn" style={{ width: 'auto', padding: '6px 12px' }} onClick={onClose}>I have copied them</button>
  </div>
)

export default Credentials
