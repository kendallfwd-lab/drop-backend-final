import { createHash, randomBytes } from 'node:crypto';

export function createTrackingToken() {
  return randomBytes(32).toString('base64url');
}

export function hashTrackingToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function isTrackingToken(value) {
  return /^[A-Za-z0-9_-]{40,80}$/.test(String(value || ''));
}

