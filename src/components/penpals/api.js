import { httpsCallable } from 'firebase/functions'
import { penpalFunctions } from '../../firebasePenpal'
import { S } from './strings'

// Calls one of the penpal Cloud Functions. Every rule that matters (matching, review, sending, delivery)
// is decided there, never in the browser.
export async function callFn(name, data) {
  if (!penpalFunctions) throw new Error('penpal-not-configured')
  const result = await httpsCallable(penpalFunctions, name)(data || {})
  return result.data
}

// The functions already return short, friendly messages. Show those; hide anything technical.
export function errorMessage(err) {
  const code = (err && err.code) || ''
  if (code === 'functions/unauthenticated') return 'Please sign in again.'
  if (code === 'functions/internal' || code === 'functions/unavailable') return S.error
  if (code.startsWith('functions/') && err.message) return err.message
  return S.error
}
