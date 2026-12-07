import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionShipment, publicShipmentLabel } from '../src/services/logisticsState.js';
import { createTrackingToken, hashTrackingToken, isTrackingToken } from '../src/services/trackingTokens.js';

test('allows only coherent logistics transitions', () => {
  assert.equal(canTransitionShipment('PENDING_PREPARATION', 'PREPARING'), true);
  assert.equal(canTransitionShipment('PENDING_PREPARATION', 'DELIVERED'), false);
  assert.equal(canTransitionShipment('DELIVERED', 'IN_TRANSIT'), false);
});

test('creates high entropy tracking tokens and stores only their hash', () => {
  const token = createTrackingToken();
  assert.equal(isTrackingToken(token), true);
  assert.match(hashTrackingToken(token), /^[a-f0-9]{64}$/);
  assert.notEqual(hashTrackingToken(token), token);
});

test('exposes customer-safe logistics labels', () => {
  assert.equal(publicShipmentLabel('READY_FOR_DISPATCH'), 'Listo para enviar');
  assert.equal(publicShipmentLabel('UNKNOWN'), 'Estado en revision');
});
