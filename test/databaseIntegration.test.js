import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import mysql from 'mysql2/promise';
import { getIntegrationDatabaseConfig } from '../scripts/integrationDatabaseConfig.js';

test('persists and authorizes logistics and marketing workflows in MySQL', {
  skip: process.env.RUN_DB_INTEGRATION_TESTS !== '1',
  timeout: 60000,
}, async () => {
  const db = getIntegrationDatabaseConfig();
  const pool = mysql.createPool({ ...db, waitForConnections: true, connectionLimit: 5, timezone: 'Z' });
  const backendDirectory = fileURLToPath(new URL('../', import.meta.url));
  const jwtSecret = randomBytes(48).toString('base64url');
  const suffix = randomUUID();
  const shipmentId = randomUUID();
  const orderId = randomUUID();
  const productId = `integration-${suffix}`;
  const orderCode = `IT${suffix.replaceAll('-', '').slice(0, 30)}`;
  let server;
  let serverOutput = '';
  let baseUrl;
  const users = {};
  const checkoutEmails = [];
  const checkoutOrderIds = [];
  let lastHealthError;

  const response = async (path, { role, method = 'GET', body } = {}) => fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(role ? { cookie: `dz_admin_session=${jwt.sign({ sub: String(users[role]), role }, jwtSecret, { expiresIn: '5m', issuer: 'drop-zone-admin' })}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  try {
    for (const role of ['admin', 'colaborador', 'auditor', 'cliente']) {
      const [result] = await pool.execute(
        'INSERT INTO users(name,email,password_hash,role,enabled) VALUES(?,?,?,?,1)',
        [`Integration ${role}`, `${role}-${suffix}@example.invalid`, 'unused-test-hash', role],
      );
      users[role] = result.insertId;
    }
    await pool.execute(
      'INSERT INTO products(id,name,price_crc,image,active) VALUES(?,?,10000,?,1)',
      [productId, `Producto integration ${suffix}`, '/images/test-product.png'],
    );
    await pool.execute(
      'INSERT INTO inventory_items(product_id,sku,quantity,min_stock,counted) VALUES(?,?,50,1,1)',
      [productId, `SKU-${suffix}`],
    );
    await pool.execute(
      "INSERT INTO orders(id,code,customer_name,customer_email,customer_phone_snapshot,status,total_crc) VALUES(?,?,?,?,'80000000','Pendiente',10000)",
      [orderId, orderCode, `Cliente ${suffix}`, `customer-${suffix}@example.invalid`],
    );
    await pool.execute(
      'INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,1,10000)',
      [orderId, productId, `Producto integration ${suffix}`],
    );
    await pool.execute(
      "INSERT INTO shipments(id,order_id,current_status,version) VALUES(?,?,'PENDING_PREPARATION',1)",
      [shipmentId, orderId],
    );

    const portProbe = createServer();
    await new Promise((resolve, reject) => {
      portProbe.once('error', reject);
      portProbe.listen(0, '127.0.0.1', resolve);
    });
    const port = portProbe.address().port;
    await new Promise(resolve => portProbe.close(resolve));
    baseUrl = `http://127.0.0.1:${port}`;
    const childEnv = {
      ...process.env,
      DB_HOST: db.host,
      DB_PORT: String(db.port),
      DB_NAME: db.database,
      DB_USER: db.user,
      DB_PASSWORD: db.password,
      JWT_SECRET: jwtSecret,
      PORT: String(port),
      NODE_ENV: 'test',
    };
    delete childEnv.N8N_EVENTS_WEBHOOK_URL;
    delete childEnv.N8N_EVENTS_WEBHOOK_SECRET;
    server = spawn(process.execPath, ['src/server.js'], {
      cwd: backendDirectory,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.setEncoding('utf8').on('data', chunk => { serverOutput += chunk; });
    server.stderr.setEncoding('utf8').on('data', chunk => { serverOutput += chunk; });

    let healthy = false;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (server.exitCode !== null) break;
      try {
        const health = await fetch(`${baseUrl}/api/health`);
        if (health.ok) { healthy = true; break; }
        lastHealthError = new Error(`El healthcheck devolvió HTTP ${health.status}.`);
      } catch (error) {
        lastHealthError = error;
      }
      await delay(250);
    }
    assert.equal(healthy, true, `API de integración no inició. ${serverOutput} ${lastHealthError || ''}`);

    const checkoutBody = {
      customerName: `Checkout ${suffix}`,
      customerEmail: `checkout-${suffix}@example.invalid`,
      phone: '87654321',
      items: [{ productId, quantity: 2, options: [] }],
      privacyAccepted: true,
      termsAccepted: true,
      marketingAccepted: false,
      idempotencyKey: `checkout-${suffix}`,
      deliveryMethod: 'pickup',
    };
    checkoutEmails.push(checkoutBody.customerEmail);
    const checkout = await response('/api/store/orders', { method: 'POST', body: checkoutBody });
    assert.equal(checkout.status, 201);
    const createdOrder = await checkout.json();
    checkoutOrderIds.push(createdOrder.id);
    assert.equal(createdOrder.totalCRC, 20000);
    assert.equal(createdOrder.logisticsStatus, 'PENDING_PREPARATION');
    const checkoutReplay = await response('/api/store/orders', { method: 'POST', body: checkoutBody });
    assert.equal(checkoutReplay.status, 200);
    assert.equal((await checkoutReplay.json()).replayed, true);
    const mismatchedReplay = await response('/api/store/orders', {
      method: 'POST',
      body: { ...checkoutBody, items: [{ productId, quantity: 3, options: [] }] },
    });
    assert.equal(mismatchedReplay.status, 409);
    const tracking = await response(`/api/store/tracking/${createdOrder.trackingToken}`);
    assert.equal(tracking.status, 200);
    assert.equal((await tracking.json()).order.code, createdOrder.code);
    const [trackingHashes] = await pool.execute(
      'SELECT token_hash AS tokenHash FROM tracking_access WHERE order_id=?',
      [createdOrder.id],
    );
    assert.ok(trackingHashes.some(row => row.tokenHash === createHash('sha256').update(createdOrder.trackingToken).digest('hex')));

    const raceBody = {
      ...checkoutBody,
      customerName: `Race ${suffix}`,
      customerEmail: `race-${suffix}@example.invalid`,
      items: [{ productId, quantity: 1, options: [] }],
      idempotencyKey: `race-${suffix}`,
    };
    checkoutEmails.push(raceBody.customerEmail);
    const raceResults = await Promise.all([
      response('/api/store/orders', { method: 'POST', body: raceBody }),
      response('/api/store/orders', { method: 'POST', body: raceBody }),
    ]);
    assert.deepEqual(raceResults.map(item => item.status).sort(), [200, 201]);
    const raceOrders = await Promise.all(raceResults.map(item => item.json()));
    assert.equal(raceOrders[0].id, raceOrders[1].id);
    checkoutOrderIds.push(raceOrders[0].id);
    const [[stockAfterCheckout]] = await pool.execute('SELECT quantity FROM inventory_items WHERE product_id=?', [productId]);
    assert.equal(Number(stockAfterCheckout.quantity), 47);

    assert.equal((await response('/api/admin/logistics/shipments')).status, 401);
    assert.equal((await response('/api/admin/marketing/campaigns', { role: 'cliente' })).status, 403);
    assert.equal((await response('/api/admin/marketing/campaigns', { role: 'auditor' })).status, 403);

    const shipmentListResponse = await response(`/api/admin/logistics/shipments?search=${orderCode}`, { role: 'auditor' });
    assert.equal(shipmentListResponse.status, 200);
    const shipmentList = await shipmentListResponse.json();
    const publicShipment = shipmentList.items.find(item => item.id === shipmentId);
    assert.equal(publicShipment.customerName, 'Cliente');
    assert.equal('customerEmail' in publicShipment, false);
    assert.equal((await response(`/api/admin/logistics/shipments/${shipmentId}`, { role: 'auditor' })).status, 403);

    const concurrentChanges = await Promise.all([1, 2].map(() => response(
      `/api/admin/logistics/shipments/${shipmentId}/status`,
      { role: 'colaborador', method: 'PATCH', body: { status: 'PREPARING', version: 1 } },
    )));
    assert.deepEqual(concurrentChanges.map(item => item.status).sort(), [200, 409]);
    const [[shipment]] = await pool.execute('SELECT current_status AS status,version FROM shipments WHERE id=?', [shipmentId]);
    assert.equal(shipment.status, 'PREPARING');
    assert.equal(Number(shipment.version), 2);
    const [[order]] = await pool.execute('SELECT status FROM orders WHERE id=?', [orderId]);
    assert.equal(order.status, 'Pendiente');
    const [[transitionEvents]] = await pool.execute(
      "SELECT COUNT(*) AS total FROM shipment_events WHERE shipment_id=? AND new_status='PREPARING'",
      [shipmentId],
    );
    const [[transitionOutbox]] = await pool.execute(
      "SELECT COUNT(*) AS total FROM notification_outbox WHERE aggregate_id=? AND event_type='shipment.status_changed'",
      [shipmentId],
    );
    assert.equal(Number(transitionEvents.total), 1);
    assert.equal(Number(transitionOutbox.total), 1);

    const assignment = await response(`/api/admin/logistics/shipments/${shipmentId}/assignment`, {
      role: 'colaborador', method: 'PATCH', body: { assignedUserId: users.colaborador, version: 2 },
    });
    assert.equal(assignment.status, 200);
    assert.equal((await assignment.json()).version, 3);
    const incidentResponse = await response(`/api/admin/logistics/shipments/${shipmentId}/incidents`, {
      role: 'colaborador', method: 'POST', body: { incidentType: 'TEST', publicDescription: 'Incidente de integración' },
    });
    assert.equal(incidentResponse.status, 201);
    const incident = await incidentResponse.json();
    assert.equal((await response(`/api/admin/logistics/incidents/${incident.id}/resolve`, {
      role: 'admin', method: 'PATCH', body: { resolutionNote: 'Resuelto en fixture aislado' },
    })).status, 200);

    const campaign = await response('/api/admin/marketing/campaigns', {
      role: 'colaborador', method: 'POST', body: { name: `Campaña ${suffix}`, objective: 'Prueba de integración' },
    });
    assert.equal(campaign.status, 201);
    const campaignBody = await campaign.json();
    users.campaignId = campaignBody.id;
    const creative = await response('/api/admin/marketing/creatives', {
      role: 'colaborador',
      method: 'POST',
      body: {
        name: `Creatividad ${suffix}`,
        productId,
        campaignId: campaignBody.id,
        plan: {
          formatId: 'SQUARE_POST',
          templateId: 'PREMIUM_DARK',
          headline: 'Prueba de integración',
          description: 'Contenido local, sin publicación.',
          buttonText: 'Ver producto',
        },
      },
    });
    assert.equal(creative.status, 201);
    const creativeBody = await creative.json();
    assert.ok(creativeBody.id);
    const actualCreativeId = creativeBody.id;
    users.creativeId = actualCreativeId;

    assert.equal((await response(`/api/admin/marketing/creatives/${actualCreativeId}/submit`, { role: 'colaborador', method: 'POST' })).status, 200);
    assert.equal((await response(`/api/admin/marketing/creatives/${actualCreativeId}/approve`, { role: 'colaborador', method: 'POST' })).status, 403);
    assert.equal((await response(`/api/admin/marketing/creatives/${actualCreativeId}/approve`, { role: 'admin', method: 'POST' })).status, 200);
    const schedule = await response(`/api/admin/marketing/creatives/${actualCreativeId}/schedule`, {
      role: 'admin',
      method: 'POST',
      body: { channel: 'instagram', scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
    });
    assert.equal(schedule.status, 201);
    const scheduled = await schedule.json();
    assert.equal(scheduled.externalPublication, false);
    assert.equal((await response(`/api/admin/marketing/publications/${scheduled.id}/cancel`, {
      role: 'colaborador', method: 'PATCH',
    })).status, 200);
    const svg = await response(`/api/admin/marketing/creatives/${actualCreativeId}.svg`, { role: 'admin' });
    assert.equal(svg.status, 200);
    assert.match(await svg.text(), /<svg/);
    await pool.execute('UPDATE products SET price_crc=11000 WHERE id=?', [productId]);
    assert.equal((await response(`/api/admin/marketing/creatives/${actualCreativeId}.svg`, { role: 'admin' })).status, 409);

    const [[marketingOutbox]] = await pool.execute(
      "SELECT COUNT(*) AS total FROM notification_outbox WHERE aggregate_id IN (?,?) AND event_type LIKE 'marketing.%'",
      [actualCreativeId, scheduled.id],
    );
    assert.equal(Number(marketingOutbox.total), 3);
    Object.assign(users, { publicationId: scheduled.id, incidentId: incident.id });
  } finally {
    if (server && server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise(resolve => server.once('exit', resolve)),
        delay(10000),
      ]);
    }
    try {
      if (users.publicationId) await pool.execute('DELETE FROM marketing_publications WHERE id=?', [users.publicationId]);
      if (users.creativeId) await pool.execute('DELETE FROM marketing_creatives WHERE id=?', [users.creativeId]);
      if (users.campaignId) await pool.execute('DELETE FROM marketing_campaigns WHERE id=?', [users.campaignId]);
      if (users.creativeId || users.publicationId) {
        const aggregateIds = [users.creativeId, users.publicationId].filter(Boolean);
        const placeholders = aggregateIds.map(() => '?').join(',');
        await pool.execute(`DELETE FROM notification_outbox WHERE aggregate_id IN (${placeholders})`, aggregateIds);
      }
      const userIds = [users.admin, users.colaborador, users.auditor, users.cliente].filter(Boolean);
      if (userIds.length) {
        const placeholders = userIds.map(() => '?').join(',');
        await pool.execute(`DELETE FROM audit_logs WHERE user_id IN (${placeholders})`, userIds);
      }
      for (const email of checkoutEmails) {
        await pool.execute('DELETE FROM data_consents WHERE customer_email=?', [email]);
      }
      if (checkoutOrderIds.length) {
        const placeholders = checkoutOrderIds.map(() => '?').join(',');
        await pool.execute(`DELETE FROM tracking_access WHERE order_id IN (${placeholders})`, checkoutOrderIds);
        await pool.execute(`DELETE FROM shipment_events WHERE shipment_id IN (SELECT id FROM shipments WHERE order_id IN (${placeholders}))`, checkoutOrderIds);
        await pool.execute(`DELETE FROM shipments WHERE order_id IN (${placeholders})`, checkoutOrderIds);
        await pool.execute(`DELETE FROM order_items WHERE order_id IN (${placeholders})`, checkoutOrderIds);
        await pool.execute(`DELETE FROM order_idempotency WHERE order_id IN (${placeholders})`, checkoutOrderIds);
        await pool.execute(`DELETE FROM audit_logs WHERE entity_type='order' AND entity_id IN (${placeholders})`, checkoutOrderIds);
        await pool.execute(`DELETE FROM orders WHERE id IN (${placeholders})`, checkoutOrderIds);
      }
      if (checkoutEmails.length) {
        const placeholders = checkoutEmails.map(() => '?').join(',');
        await pool.execute(`DELETE FROM customers WHERE email IN (${placeholders})`, checkoutEmails);
      }
      if (users.incidentId) await pool.execute('DELETE FROM delivery_incidents WHERE id=?', [users.incidentId]);
      await pool.execute('DELETE FROM notification_outbox WHERE aggregate_id=?', [shipmentId]);
      await pool.execute('DELETE FROM shipment_events WHERE shipment_id=?', [shipmentId]);
      await pool.execute('DELETE FROM shipments WHERE id=?', [shipmentId]);
      await pool.execute('DELETE FROM order_items WHERE order_id=?', [orderId]);
      await pool.execute('DELETE FROM orders WHERE id=?', [orderId]);
      await pool.execute('DELETE FROM inventory_movements WHERE product_id=?', [productId]);
      await pool.execute('DELETE FROM inventory_items WHERE product_id=?', [productId]);
      await pool.execute('DELETE FROM products WHERE id=?', [productId]);
      if (userIds.length) await pool.execute(`DELETE FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`, userIds);
    } finally {
      await pool.end();
    }
  }
});
