'use strict';
// Sending e-mail from the penpal functions. Same approach as the student portal: a Gmail account with an app password
// that is kept as a Firebase secret (never in code, .env or netlify.toml). nodemailer is only loaded when a mail is really sent.

function makeGmailSender({ user, password, fromName }) {
  let transport = null;
  return async function sendMail({ to, subject, text }) {
    if (!transport) {
      const nodemailer = require('nodemailer');
      transport = nodemailer.createTransport({ service: 'gmail', auth: { user, pass: password } });
    }
    await transport.sendMail({ from: '"' + fromName + '" <' + user + '>', to, subject, text });
  };
}

// The mail for a new head teacher or reviewer. The link is one-time and expires after about an hour; an admin can send a new one.
function setupMail({ name, role, schoolName, link }) {
  const what = role === 'teacher'
    ? `a head teacher account for ${schoolName || 'your school'}`
    : 'a reviewer account';
  return {
    subject: 'Your LGI Penpals account: set your password',
    text: [
      `Hello ${name},`,
      '',
      `LGI has created ${what} on the LGI Penpals platform.`,
      '',
      'Please set your password with this one-time link. It works once and expires after about one hour:',
      link,
      '',
      'After that, sign in at https://lgimpact.org/penpals/login with this email address and your new password.',
      '',
      'If the link has expired, ask LGI to send you a new one.',
      'If you did not expect this e-mail, you can ignore it.',
      '',
      'Languages for Growth and Impact',
    ].join('\n'),
  };
}

module.exports = { makeGmailSender, setupMail };
