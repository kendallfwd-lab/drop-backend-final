const EVENT_TYPES = Object.freeze([
  'shipment.status_changed',
  'shipment.incident_reported',
  'marketing.creative_approved',
  'marketing.publication_scheduled',
  'marketing.publication_cancelled',
]);
const MAX_ATTEMPTS = 6;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
const STALE_PROCESSING_SECONDS = 30;

export function retryDelayMs(attempt) {
  return Math.min(5000 * (2 ** Math.max(0, Number(attempt) - 1)), MAX_RETRY_DELAY_MS);
}

function assertWebhookConfig(webhookUrl, secret) {
  let url;
  try { url = new URL(webhookUrl); } catch {
    throw new Error('N8N_EVENTS_WEBHOOK_URL debe ser una URL absoluta.');
  }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !localHttp) throw new Error('El webhook de n8n debe usar HTTPS; HTTP solo se permite en loopback.');
  if (String(secret || '').length < 32) throw new Error('N8N_EVENTS_WEBHOOK_SECRET debe contener al menos 32 caracteres.');
  return url.toString();
}

async function claimNextEvent(pool) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const placeholders = EVENT_TYPES.map(() => '?').join(',');
    const [rows] = await connection.execute(
      `SELECT id,event_type AS eventType,aggregate_id AS aggregateId,payload,attempts
       FROM notification_outbox
       WHERE event_type IN (${placeholders})
       AND ((status='PENDING' AND (next_attempt_at IS NULL OR next_attempt_at<=UTC_TIMESTAMP()))
         OR (status='PROCESSING' AND updated_at<UTC_TIMESTAMP()-INTERVAL ${STALE_PROCESSING_SECONDS} SECOND))
       ORDER BY created_at,id
       LIMIT 1 FOR UPDATE SKIP LOCKED`,
      EVENT_TYPES,
    );
    const event = rows[0];
    if (!event) {
      await connection.rollback();
      return null;
    }
    const attempts = Number(event.attempts) + 1;
    await connection.execute(
      "UPDATE notification_outbox SET status='PROCESSING',attempts=?,last_error=NULL WHERE id=?",
      [attempts, event.id],
    );
    await connection.commit();
    return { ...event, attempts };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function recordAttempt(pool, event, result, now) {
  if (result.sent) {
    await pool.execute(
      "UPDATE notification_outbox SET status='SENT',next_attempt_at=NULL,last_error=NULL WHERE id=? AND status='PROCESSING'",
      [event.id],
    );
    return;
  }
  const terminal = event.attempts >= MAX_ATTEMPTS;
  const retryAt = new Date(now().getTime() + retryDelayMs(event.attempts));
  await pool.execute(
    "UPDATE notification_outbox SET status=?,next_attempt_at=?,last_error=? WHERE id=? AND status='PROCESSING'",
    [terminal ? 'FAILED' : 'PENDING', terminal ? null : retryAt, result.error, event.id],
  );
}

export async function processOutboxOnce({
  pool,
  webhookUrl,
  secret,
  fetchImpl = fetch,
  now = () => new Date(),
}) {
  const endpoint = assertWebhookConfig(webhookUrl, secret);
  const event = await claimNextEvent(pool);
  if (!event) return { status: 'idle' };
  const payload = typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload;
  let result;
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-dropzone-hook-secret': secret,
        'x-dropzone-event-id': event.id,
        'idempotency-key': event.id,
      },
      body: JSON.stringify({
        eventId: event.id,
        eventType: event.eventType,
        aggregateId: event.aggregateId,
        data: payload,
      }),
      signal: AbortSignal.timeout(8000),
    });
    result = response.ok
      ? { sent: true }
      : { sent: false, error: `HTTP_${response.status}` };
  } catch {
    result = { sent: false, error: 'NETWORK_ERROR' };
  }
  await recordAttempt(pool, event, result, now);
  return { status: result.sent ? 'sent' : event.attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', eventId: event.id };
}

export function startNotificationOutboxWorker({
  pool,
  webhookUrl,
  secret,
  intervalMs = 2000,
  batchSize = 10,
  onError = error => console.error('Falló el worker de notificaciones.', error),
}) {
  const endpoint = assertWebhookConfig(webhookUrl, secret);
  let stopped = false;
  let timer;
  let running = false;
  const pump = async () => {
    if (stopped || running) return;
    running = true;
    try {
      for (let count = 0; count < batchSize && !stopped; count += 1) {
        const result = await processOutboxOnce({ pool, webhookUrl: endpoint, secret });
        if (result.status === 'idle') break;
      }
    } catch (error) {
      onError(error);
    } finally {
      running = false;
      if (!stopped) {
        timer = setTimeout(pump, intervalMs);
        timer.unref?.();
      }
    }
  };
  void pump();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
