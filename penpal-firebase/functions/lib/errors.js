'use strict';
// Business errors. index.js turns them into HttpsError with the same code.
// Codes: invalid-argument, permission-denied, not-found, already-exists, failed-precondition, resource-exhausted, unauthenticated.
class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
module.exports = { AppError };
