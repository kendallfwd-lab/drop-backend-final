import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrackingStatus } from '../src/services/trackingStages.js';

test('uses time estimates until logistics confirms a real state', () => {
  const createdAt = new Date('2026-12-08T00:00:00Z');
  const estimated = buildTrackingStatus({
    createdAt,
    logisticsStatus: 'PENDING_PREPARATION',
    orderStatus: 'Pendiente',
    now: new Date('2026-12-10T01:00:00Z'),
  });
  assert.equal(estimated.key, 'IN_TRANSIT');
  assert.equal(estimated.confirmed, false);
  assert.equal(estimated.progress, 50);

  const confirmed = buildTrackingStatus({
    createdAt,
    logisticsStatus: 'DELIVERED',
    orderStatus: 'Entregado',
    now: new Date('2026-12-10T01:00:00Z'),
  });
  assert.equal(confirmed.key, 'DELIVERED');
  assert.equal(confirmed.confirmed, true);
  assert.equal(confirmed.progress, 100);
});
