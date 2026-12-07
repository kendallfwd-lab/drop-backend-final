import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { canTransitionShipment, LOGISTICS_STATES, publicShipmentLabel } from '../services/logisticsState.js';

const router = Router();
router.use(requireAuth);
const readers = requireRoles('admin', 'colaborador', 'auditor');
const operators = requireRoles('admin', 'colaborador');
const text = (value, max) => String(value || '').trim().slice(0, max);

router.get('/operators', operators, async (_req, res, next) => {
  try {
    const [items] = await pool.execute("SELECT id,name,role FROM users WHERE enabled=1 AND role IN ('admin','colaborador') ORDER BY name");
    res.json({ items });
  } catch (error) { next(error); }
});

router.get('/shipments', readers, async (req, res, next) => {
  try {
    const params = [];
    const filters = [];
    if (req.query.status) {
      const status = text(req.query.status, 40);
      if (!LOGISTICS_STATES.includes(status)) return res.status(400).json({ message: 'El estado logístico no es válido.' });
      filters.push('s.current_status=?'); params.push(status);
    }
    if (req.query.assignedTo) {
      const assignedTo = Number(req.query.assignedTo);
      if (!Number.isSafeInteger(assignedTo) || assignedTo < 1) return res.status(400).json({ message: 'El responsable seleccionado no es válido.' });
      filters.push('s.assigned_user_id=?'); params.push(assignedTo);
    }
    const search = text(req.query.search, 120);
    if (search) {
      filters.push(req.user.role === 'auditor' ? '(o.code LIKE ? OR i.invoice_number LIKE ?)' : '(o.code LIKE ? OR i.invoice_number LIKE ? OR o.customer_name LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
      if (req.user.role !== 'auditor') params.push(`%${search}%`);
    }
    const [items] = await pool.execute(`SELECT s.id,s.order_id AS orderId,o.code AS orderCode,i.invoice_number AS invoiceNumber,o.customer_name AS customerName,o.total_crc AS totalCRC,o.status AS orderStatus,i.payment_status AS paymentStatus,s.current_status AS logisticsStatus,s.delivery_method AS deliveryMethod,s.estimated_delivery_at AS estimatedDeliveryAt,s.assigned_user_id AS assignedUserId,u.name AS assignedUser,s.version,s.created_at AS createdAt,COUNT(DISTINCT di.id) AS openIncidents,COALESCE(GROUP_CONCAT(DISTINCT CONCAT(oi.product_name,' x',oi.quantity) ORDER BY oi.id SEPARATOR ', '),'') AS itemSummary FROM shipments s JOIN orders o ON o.id=s.order_id LEFT JOIN invoices i ON i.order_id=o.id AND i.status='Emitida' LEFT JOIN users u ON u.id=s.assigned_user_id LEFT JOIN order_items oi ON oi.order_id=o.id LEFT JOIN delivery_incidents di ON di.shipment_id=s.id AND di.status='OPEN' ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''} GROUP BY s.id ORDER BY s.updated_at DESC LIMIT 300`, params);
    res.json({ items: items.map(item => ({ ...item, customerName: req.user.role === 'auditor' ? 'Cliente' : item.customerName, totalCRC: Number(item.totalCRC), version: Number(item.version), openIncidents: Number(item.openIncidents) })) });
  } catch (error) { next(error); }
});

router.get('/shipments/:id', operators, async (req, res, next) => {
  try {
    const [[shipment]] = await pool.execute('SELECT s.*,o.code AS orderCode,o.customer_name AS customerName,o.customer_email AS customerEmail,o.customer_phone_snapshot AS customerPhone,o.total_crc AS totalCRC,o.status AS orderStatus,i.invoice_number AS invoiceNumber,i.payment_status AS paymentStatus,u.name AS assignedUser FROM shipments s JOIN orders o ON o.id=s.order_id LEFT JOIN invoices i ON i.order_id=o.id LEFT JOIN users u ON u.id=s.assigned_user_id WHERE s.id=?', [req.params.id]);
    if (!shipment) return res.status(404).json({ message: 'No se encontro la entrega.' });
    const [items] = await pool.execute('SELECT oi.product_id AS productId,oi.product_name AS productName,oi.quantity,oi.unit_price_crc AS unitPriceCRC,p.image FROM order_items oi LEFT JOIN products p ON p.id=oi.product_id WHERE oi.order_id=? ORDER BY oi.id', [shipment.order_id]);
    const [events] = await pool.execute('SELECT id,previous_status AS previousStatus,new_status AS newStatus,public_description AS publicDescription,internal_notes AS internalNotes,source,event_timestamp AS eventTimestamp FROM shipment_events WHERE shipment_id=? ORDER BY event_timestamp,id', [shipment.id]);
    const [incidents] = await pool.execute('SELECT id,incident_type AS incidentType,public_description AS publicDescription,internal_notes AS internalNotes,resolution_note AS resolutionNote,status,created_at AS createdAt,resolved_at AS resolvedAt FROM delivery_incidents WHERE shipment_id=? ORDER BY created_at DESC', [shipment.id]);
    res.json({ shipment: { ...shipment, totalCRC: Number(shipment.totalCRC), version: Number(shipment.version), items, events, incidents } });
  } catch (error) { next(error); }
});

router.patch('/shipments/:id/status', operators, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const nextStatus = text(req.body?.status, 40);
    const expectedVersion = Number(req.body?.version);
    const internalNotes = text(req.body?.internalNotes, 1000) || null;
    await connection.beginTransaction();
    const [[shipment]] = await connection.execute('SELECT id,order_id AS orderId,current_status AS currentStatus,version FROM shipments WHERE id=? FOR UPDATE', [req.params.id]);
    if (!shipment) { await connection.rollback(); return res.status(404).json({ message: 'No se encontro la entrega.' }); }
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(shipment.version)) { await connection.rollback(); return res.status(409).json({ message: 'La entrega cambio mientras la editabas. Actualiza los datos e intenta de nuevo.' }); }
    if (!canTransitionShipment(shipment.currentStatus, nextStatus)) { await connection.rollback(); return res.status(409).json({ message: `No se permite pasar de ${shipment.currentStatus} a ${nextStatus}.` }); }
    if (nextStatus === shipment.currentStatus) { await connection.rollback(); return res.json({ id: shipment.id, status: nextStatus, version: Number(shipment.version) }); }
    await connection.execute("UPDATE shipments SET current_status=?,version=version+1,dispatched_at=CASE WHEN ?='IN_TRANSIT' THEN COALESCE(dispatched_at,UTC_TIMESTAMP()) ELSE dispatched_at END,delivered_at=CASE WHEN ?='DELIVERED' THEN COALESCE(delivered_at,UTC_TIMESTAMP()) ELSE delivered_at END WHERE id=?", [nextStatus, nextStatus, nextStatus, shipment.id]);
    await connection.execute('INSERT INTO shipment_events(shipment_id,previous_status,new_status,public_description,internal_notes,actor_user_id,source,idempotency_key) VALUES(?,?,?,?,?,?,\'admin\',?)', [shipment.id, shipment.currentStatus, nextStatus, publicShipmentLabel(nextStatus), internalNotes, req.user.sub, randomUUID()]);
    const eventId = randomUUID();
    await connection.execute('INSERT INTO notification_outbox(id,event_type,aggregate_id,payload,status) VALUES(?,?,?,?,\'PENDING\')', [eventId, 'shipment.status_changed', shipment.id, JSON.stringify({ shipmentId: shipment.id, orderId: shipment.orderId, previousStatus: shipment.currentStatus, status: nextStatus })]);
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'UPDATE_STATUS\',\'shipment\',?,?)', [req.user.sub, shipment.id, JSON.stringify({ previousStatus: shipment.currentStatus, status: nextStatus, expectedVersion })]);
    await connection.commit();
    res.json({ id: shipment.id, status: nextStatus, version: expectedVersion + 1 });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

router.patch('/shipments/:id/assignment', operators, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const assignedUserId = req.body?.assignedUserId == null ? null : Number(req.body.assignedUserId);
    const expectedVersion = Number(req.body?.version);
    if (assignedUserId !== null && (!Number.isSafeInteger(assignedUserId) || assignedUserId < 1)) return res.status(400).json({ message: 'El responsable seleccionado no es válido.' });
    await connection.beginTransaction();
    const [[shipment]] = await connection.execute('SELECT id,assigned_user_id AS assignedUserId,version FROM shipments WHERE id=? FOR UPDATE', [req.params.id]);
    if (!shipment) { await connection.rollback(); return res.status(404).json({ message: 'No se encontro la entrega.' }); }
    if (!Number.isInteger(expectedVersion) || expectedVersion !== Number(shipment.version)) { await connection.rollback(); return res.status(409).json({ message: 'La entrega cambio mientras la editabas. Actualiza los datos e intenta de nuevo.' }); }
    if (assignedUserId !== null) {
      const [[user]] = await connection.execute("SELECT id FROM users WHERE id=? AND enabled=1 AND role IN ('admin','colaborador')", [assignedUserId]);
      if (!user) { await connection.rollback(); return res.status(400).json({ message: 'El responsable no esta habilitado para operaciones.' }); }
    }
    if (String(shipment.assignedUserId ?? '') === String(assignedUserId ?? '')) { await connection.rollback(); return res.json({ ok: true, version: Number(shipment.version) }); }
    const version = Number(shipment.version) + 1;
    await connection.execute('UPDATE shipments SET assigned_user_id=?,version=? WHERE id=?', [assignedUserId, version, shipment.id]);
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'ASSIGN\',\'shipment\',?,?)', [req.user.sub, shipment.id, JSON.stringify({ assignedUserId, version })]);
    await connection.commit();
    res.json({ ok: true, version });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

router.post('/shipments/:id/incidents', operators, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const incidentType = text(req.body?.incidentType, 60);
    const publicDescription = text(req.body?.publicDescription, 300) || 'Se reportó una incidencia de entrega.';
    const internalNotes = text(req.body?.internalNotes, 1000) || null;
    if (!incidentType) return res.status(400).json({ message: 'Indica el tipo de incidencia.' });
    await connection.beginTransaction();
    const [[shipment]] = await connection.execute('SELECT id,current_status AS currentStatus FROM shipments WHERE id=? FOR UPDATE', [req.params.id]);
    if (!shipment) { await connection.rollback(); return res.status(404).json({ message: 'No se encontro la entrega.' }); }
    const id = randomUUID();
    await connection.execute('INSERT INTO delivery_incidents(id,shipment_id,incident_type,public_description,internal_notes,created_by) VALUES(?,?,?,?,?,?)', [id, shipment.id, incidentType, publicDescription, internalNotes, req.user.sub]);
    await connection.execute('INSERT INTO shipment_events(shipment_id,previous_status,new_status,public_description,internal_notes,actor_user_id,source,idempotency_key) VALUES(?,?,?,?,?,?,\'admin\',?)', [shipment.id, shipment.currentStatus, shipment.currentStatus, publicDescription, internalNotes, req.user.sub, `incident:${id}`]);
    await connection.execute('INSERT INTO notification_outbox(id,event_type,aggregate_id,payload,status) VALUES(?,?,?,? ,\'PENDING\')', [randomUUID(), 'shipment.incident_reported', shipment.id, JSON.stringify({ shipmentId: shipment.id, incidentId: id })]);
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'CREATE\',\'delivery_incident\',?,?)', [req.user.sub, id, JSON.stringify({ shipmentId: shipment.id, incidentType })]);
    await connection.commit();
    res.status(201).json({ id, status: 'OPEN' });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

router.patch('/incidents/:id/resolve', operators, async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const resolutionNote = text(req.body?.resolutionNote, 1000) || null;
    await connection.beginTransaction();
    const [[incident]] = await connection.execute('SELECT id,shipment_id AS shipmentId,status FROM delivery_incidents WHERE id=? FOR UPDATE', [req.params.id]);
    if (!incident) { await connection.rollback(); return res.status(404).json({ message: 'No se encontro la incidencia.' }); }
    if (incident.status !== 'OPEN') { await connection.rollback(); return res.status(409).json({ message: 'La incidencia ya fue resuelta.' }); }
    await connection.execute("UPDATE delivery_incidents SET status='RESOLVED',resolution_note=?,resolved_by=?,resolved_at=UTC_TIMESTAMP() WHERE id=?", [resolutionNote, req.user.sub, incident.id]);
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'RESOLVE\',\'delivery_incident\',?,?)', [req.user.sub, incident.id, JSON.stringify({ shipmentId: incident.shipmentId })]);
    await connection.commit();
    res.json({ id: incident.id, status: 'RESOLVED' });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

export default router;
