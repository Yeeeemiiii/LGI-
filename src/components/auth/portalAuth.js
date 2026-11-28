// Helpers for the portal login.
// Firebase Auth needs an email-style id, so the person types a short user id
// (for example "amara.okafor.123" or a tutor id) and we add a fixed internal domain.
export const PORTAL_EMAIL_DOMAIN = 'portal.lgimpact.org';

export const ROLES = ['admin', 'tutor', 'student'];

// Lowercase, strip accents, remove spaces. Keep letters, digits, dots, dashes and underscores.
export function normaliseUserId(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9._-]/g, '');
}

export function userIdToEmail(input) {
  const id = normaliseUserId(input);
  return id ? `${id}@${PORTAL_EMAIL_DOMAIN}` : '';
}

export function emailToUserId(email) {
  const suffix = `@${PORTAL_EMAIL_DOMAIN}`;
  return email && email.endsWith(suffix) ? email.slice(0, -suffix.length) : email || '';
}
