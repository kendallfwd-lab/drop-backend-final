import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { processOutboxOnce, retryDelayMs } from '../src/services/notificationOutbox.js';

function fakePool(initialEvent) {
  const event = initialEvent ? { ...initialEvent } : null;
  const state = { event, connectionAcquired: false, update: null };
  const pool = {
    async getConnection() {
      state.connectionAcquired = true;
      return {
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
        async execute(sql, params) {
          if (sql.includes('SELECT id,event_type')) {
            const supported = params.includes(event?.eventType);
            return [[event && supported ? { ...event } : null].filter(Boolean)];
          }
          event.attempts = params[0];
          return [{ affectedRows: 1 }];
        },
      };
    },
    async execute(sql, params) {
      state.update = { sql, params };
      return [{ affectedRows: 1 }];
    },
  };
  return { pool, state };
}

const config = { webhookUrl: 'https://n8n.example.invalid/webhook/dropzone/events', secret: 'x'.repeat(40) };

test('claims supported outbox events and sends a stable idempotency key', async () => {
  const { pool, state } = fakePool({
    id: 'event-1',
    eventType: 'shipment.status_changed',
    aggregateId: 'shipment-1',
    payload: { status: 'IN_TRANSIT' },
    attempts: 0,
  });
  let request;
  const result = await processOutboxOnce({
    pool,
    ...config,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 202 };
    },
  });
  assert.deepEqual(result, { status: 'sent', eventId: 'event-1' });
  assert.equal(request.options.headers['idempotency-key'], 'event-1');
  assert.equal(request.options.headers['x-dropzone-event-id'], 'event-1');
  assert.deepEqual(JSON.parse(request.options.body).data, { status: 'IN_TRANSIT' });
  assert.match(state.update.sql, /SET status='SENT'/);
  assert.equal(state.update.params[0], 'event-1');
});

test('retries transient webhook failures with bounded backoff', async () => {
  const { pool, state } = fakePool({
    id: 'event-2',
    eventType: 'shipment.incident_reported',
    aggregateId: 'shipment-2',
    payload: {},
    attempts: 0,
  });
  const result = await processOutboxOnce({ pool, ...config, fetchImpl: async () => { throw new Error('redacted'); } });
  assert.deepEqual(result, { status: 'retry', eventId: 'event-2' });
  assert.equal(state.update.params[0], 'PENDING');
  assert.equal(state.update.params[2], 'NETWORK_ERROR');
  assert.equal(retryDelayMs(1), 5000);
  assert.equal(retryDelayMs(99), 60 * 60 * 1000);
});

test('does not deliver unsupported events and fails closed on weak secrets', async () => {
  const { pool, state } = fakePool({
    id: 'order-event',
    eventType: 'order.created',
    aggregateId: 'order-1',
    payload: {},
    attempts: 0,
  });
  let called = false;
  const result = await processOutboxOnce({ pool, ...config, fetchImpl: async () => { called = true; return { ok: true }; } });
  assert.deepEqual(result, { status: 'idle' });
  assert.equal(called, false);
  assert.equal(state.update, null);
  state.connectionAcquired = false;
  await assert.rejects(processOutboxOnce({ pool, webhookUrl: config.webhookUrl, secret: 'short' }), /32 caracteres/);
  assert.equal(state.connectionAcquired, false);
});

test('marks exhausted deliveries as terminal failures', async () => {
  const { pool, state } = fakePool({
    id: 'event-3',
    eventType: 'marketing.creative_approved',
    aggregateId: 'creative-3',
    payload: {},
    attempts: 5,
  });
  const result = await processOutboxOnce({ pool, ...config, fetchImpl: async () => ({ ok: false, status: 503 }) });
  assert.deepEqual(result, { status: 'failed', eventId: 'event-3' });
  assert.equal(state.update.params[0], 'FAILED');
  assert.equal(state.update.params[2], 'HTTP_503');
});

test('exports an inactive n8n event receiver with no external action nodes', async () => {
  const workflow = JSON.parse(await readFile(new URL('../n8n/workflows/05-outbox-events.json', import.meta.url), 'utf8'));
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.nodes.map(node => node.type).filter(type => type === 'n8n-nodes-base.emailSend' || type === 'n8n-nodes-base.httpRequest'), []);
  assert.ok(workflow.nodes.some(node => node.name === 'Validar secreto del evento'));
  assert.ok(workflow.nodes.some(node => node.name === 'Confirmar recepción'));
});
