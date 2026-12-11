import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { validEmail, validPositiveInteger } from '../services/validation.js';
import { createTrackingToken, hashTrackingToken, isTrackingToken } from '../services/trackingTokens.js';
import { publicShipmentLabel } from '../services/logisticsState.js';
import { buildTrackingStatus } from '../services/trackingStages.js';
import { ensureInternalOrderInvoice } from '../services/internalInvoice.js';
import { aggregateOrderQuantities, authorizedUnitPrice, calculateOrderPricing, hasValidOrderConsents, orderRequestHash } from '../services/orderPricing.js';

const router = Router();
const trackingExpiry = () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

async function issueTrackingAccess(executor, orderId) {
  const token = createTrackingToken();
  await executor.execute('INSERT INTO tracking_access(order_id,token_hash,expires_at) VALUES(?,?,?)', [orderId, hashTrackingToken(token), trackingExpiry()]);
  return token;
}

router.post('/whatsapp-orders', async (req, res, next) => {
  const { items, idempotencyKey } = req.body || {};
  if (!Array.isArray(items) || items.length < 1 || items.length > 20 || !String(idempotencyKey || '').match(/^[A-Za-z0-9_-]{16,80}$/)) return res.status(400).json({ message: 'El carrito o la clave de pedido no son válidos.' });
  const quantities = items.map(line => ({ productId: String(line?.productId || '').trim(), quantity: Number(line?.quantity), options: Array.isArray(line?.options) ? line.options.map(option => String(option).trim()) : [] }));
  if (quantities.some(line => !line.productId || line.productId.length > 120 || !validPositiveInteger(line.quantity) || line.quantity > 99 || line.options.length > 6 || line.options.some(option => !option || option.length > 120))) return res.status(400).json({ message: 'Cada producto debe tener opciones y una cantidad válida.' });
  const safeRequest = { customerName: 'Cliente WhatsApp', customerEmail: '', phone: '', privacyAccepted: false, termsAccepted: false, marketingAccepted: false, deliveryMethod: 'coordination_pending', deliveryAddress: '', province: '', canton: '', district: '', items: quantities };
  const requestHash = orderRequestHash(safeRequest, process.env.JWT_SECRET);
  const connection = await pool.getConnection();
  try {
    const [[existing]] = await connection.execute('SELECT o.id,o.code,o.total_crc AS totalCRC,o.status,k.request_hash AS requestHash,i.invoice_number AS invoiceNumber FROM order_idempotency k JOIN orders o ON o.id=k.order_id LEFT JOIN invoices i ON i.order_id=o.id WHERE k.idempotency_key=?', [idempotencyKey]);
    if (existing) {
      if (existing.requestHash && existing.requestHash !== requestHash) return res.status(409).json({ message: 'La clave de pedido ya se utilizó para otro carrito.' });
      const trackingToken = await issueTrackingAccess(connection, existing.id);
      return res.json({ ...existing, trackingToken, replayed: true });
    }
    await connection.beginTransaction();
    const products = new Map();
    for (const productId of [...new Set(quantities.map(line => line.productId))].sort()) {
      const [[product]] = await connection.execute('SELECT p.id,p.name,p.category,p.price_crc AS priceCRC,p.variants,p.selection_options AS selectionOptions,i.quantity AS stock,i.counted FROM products p LEFT JOIN inventory_items i ON i.product_id=p.id WHERE p.id=? AND p.active=1 FOR UPDATE', [productId]);
      if (!product) throw Object.assign(new Error('Uno de los productos no está disponible.'), { status: 400 });
      if (!product.counted || product.stock === null || product.stock === undefined) throw Object.assign(new Error(`La disponibilidad de ${product.name} aún no está confirmada.`), { status: 409 });
      products.set(productId, product);
    }
    const orderItems = quantities.map(line => ({ ...line, product: products.get(line.productId) }));
    const pricing = calculateOrderPricing(orderItems);
    const total = pricing.total;
    const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(new Date()));
    await connection.execute('INSERT INTO order_sequences(year_num,last_seq) VALUES(?,LAST_INSERT_ID(1049)) ON DUPLICATE KEY UPDATE last_seq=LAST_INSERT_ID(last_seq+1)', [year]);
    const [[sequence]] = await connection.execute('SELECT LAST_INSERT_ID() AS sequence');
    const id = randomUUID();
    const code = `DZ-${year}-${String(sequence.sequence).padStart(6, '0')}`;
    await connection.execute("INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,total_crc,status,stock_deducted) VALUES(?,?,?,?,?,?,?,'Pendiente',0)", [id, code, null, 'Cliente WhatsApp', null, null, total]);
    await connection.execute('INSERT INTO order_idempotency(idempotency_key,order_id,request_hash) VALUES(?,?,?)', [idempotencyKey, id, requestHash]);
    for (const line of orderItems) await connection.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc,selection_snapshot) VALUES(?,?,?,?,?,?)', [id, line.productId, line.product.name, line.quantity, authorizedUnitPrice(line.product, line.options), JSON.stringify(line.options)]);
    for (const discount of pricing.discounts) await connection.execute('INSERT INTO order_discounts(order_id,discount_code,amount_crc) VALUES(?,?,?)', [id, discount.id, discount.amount]);
    const shipmentId = randomUUID();
    await connection.execute('INSERT INTO shipments(id,order_id,delivery_method) VALUES(?,?,?)', [shipmentId, id, 'coordination_pending']);
    await connection.execute("INSERT INTO shipment_events(shipment_id,new_status,public_description,source,idempotency_key) VALUES(?,'PENDING_PREPARATION',?,'storefront',?)", [shipmentId, publicShipmentLabel('PENDING_PREPARATION'), `whatsapp-order-created:${id}`]);
    const trackingToken = await issueTrackingAccess(connection, id);
    const invoice = await ensureInternalOrderInvoice(connection, { id, customerId: null, customerName: 'Cliente WhatsApp', customerEmail: null, customerPhoneSnapshot: null, totalCRC: total });
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(NULL,\'CREATE\',\'order\',?,?)', [id, JSON.stringify({ code, source: 'whatsapp', itemCount: orderItems.length, totalCRC: total, inventoryReserved: false, invoiceNumber: invoice.invoiceNumber })]);
    await connection.commit();
    res.status(201).json({ id, code, invoiceNumber: invoice.invoiceNumber, totalCRC: total, status: 'Pendiente', logisticsStatus: 'PENDING_PREPARATION', trackingToken });
  } catch (error) { await connection.rollback(); if (error.code === 'ER_DUP_ENTRY') return next(Object.assign(new Error('El pedido ya fue procesado. Reintentá con el carrito actualizado.'), { status: 409 })); next(error); } finally { connection.release(); }
});

router.post('/orders', async (req, res, next) => {
  const { customerName, customerEmail, phone, items, privacyAccepted, termsAccepted, marketingAccepted, idempotencyKey, deliveryMethod, deliveryAddress, province, canton, district } = req.body || {};
  const name = String(customerName || '').trim();
  const email = String(customerEmail || '').trim().toLowerCase();
  const normalizedDeliveryMethod = String(deliveryMethod || 'coordination_pending').trim();
  const allowedDeliveryMethods = new Set(['coordination_pending', 'pickup', 'local_delivery', 'carrier']);
  if (name.length < 2 || name.length > 140 || !validEmail(email) || !Array.isArray(items) || items.length < 1 || items.length > 20 || !hasValidOrderConsents({privacyAccepted,termsAccepted,marketingAccepted}) || !String(idempotencyKey || '').match(/^[A-Za-z0-9_-]{16,80}$/) || !allowedDeliveryMethods.has(normalizedDeliveryMethod)) return res.status(400).json({ message: 'Revisá tus datos, el método de entrega, los productos, la aceptación de privacidad y términos, y volvé a enviar el pedido.' });
  if (phone && String(phone).length > 40) return res.status(400).json({ message: 'El teléfono supera el largo permitido.' });
  if(items.some(line=>!line||typeof line!=='object'||(line.options!==undefined&&!Array.isArray(line.options))||(Array.isArray(line.options)&&(line.options.length>6||line.options.some(option=>typeof option!=='string'||!option.trim()||option.length>120)))))return res.status(400).json({message:'Las opciones seleccionadas no son válidas.'});
  const quantities = items.map(line => ({ productId: String(line.productId || '').trim(), quantity: Number(line.quantity), options:Array.isArray(line.options)?line.options.map(option=>option.trim()):[] }));
  if (quantities.some(line => !line.productId || line.productId.length>120 || !validPositiveInteger(line.quantity) || line.quantity > 99)) return res.status(400).json({ message: 'Cada producto debe tener opciones y una cantidad válida.' });
  const safeRequest = { customerName:name, customerEmail:email, phone:String(phone||'').trim(), privacyAccepted:Boolean(privacyAccepted), termsAccepted:Boolean(termsAccepted), marketingAccepted:Boolean(marketingAccepted), deliveryMethod:normalizedDeliveryMethod, deliveryAddress:String(deliveryAddress||'').trim().slice(0,500), province:String(province||'').trim().slice(0,100), canton:String(canton||'').trim().slice(0,100), district:String(district||'').trim().slice(0,100), items:quantities };
  const requestHash = orderRequestHash(safeRequest, process.env.JWT_SECRET);
  const connection = await pool.getConnection();
  try {
    const [[existing]] = await connection.execute('SELECT o.id,o.code,o.total_crc AS totalCRC,o.status,k.request_hash AS requestHash FROM order_idempotency k JOIN orders o ON o.id=k.order_id WHERE k.idempotency_key=?', [idempotencyKey]);
    if (existing) {
      if(existing.requestHash&&existing.requestHash!==requestHash)return res.status(409).json({message:'La clave de idempotencia ya se utilizó para otro pedido.'});
      const trackingToken = await issueTrackingAccess(connection, existing.id);
      return res.status(200).json({ ...existing, trackingToken, replayed: true });
    }
    await connection.beginTransaction();
    const [[oldCustomer]] = await connection.execute('SELECT id FROM customers WHERE email=? FOR UPDATE', [email]);
    let customerId = oldCustomer?.id;
    if (customerId) await connection.execute('UPDATE customers SET name=?,phone=? WHERE id=?', [name, String(phone || '').slice(0, 40) || null, customerId]);
    else { const [customer] = await connection.execute('INSERT INTO customers(name,email,phone) VALUES(?,?,?)', [name, email, String(phone || '').slice(0, 40) || null]); customerId = customer.insertId; }
    const products = new Map();
    for (const productId of [...new Set(quantities.map(line=>line.productId))].sort()) {
      const [[product]] = await connection.execute('SELECT p.id,p.name,p.category,p.price_crc AS priceCRC,p.variants,p.selection_options AS selectionOptions,i.quantity AS stock,i.counted FROM products p LEFT JOIN inventory_items i ON i.product_id=p.id WHERE p.id=? AND p.active=1 FOR UPDATE', [productId]);
      if (!product) throw Object.assign(new Error('Uno de los productos no está disponible.'), { status: 400 });
      if (!product.counted || product.stock===null || product.stock===undefined) throw Object.assign(new Error(`La disponibilidad de ${product.name} aún no está confirmada.`), { status: 409 });
      products.set(productId,product);
    }
    const orderItems = quantities.map(line=>({...line,product:products.get(line.productId)}));
    const reservationQuantities=aggregateOrderQuantities(orderItems);
    for(const [productId,quantity] of reservationQuantities){
      const product=products.get(productId);
      if(Number(product.stock)<quantity)throw Object.assign(new Error(`No hay existencias suficientes de ${product.name}.`),{status:409});
    }
    const pricing=calculateOrderPricing(orderItems);const total=pricing.total;
    const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(new Date()));
    await connection.execute('INSERT INTO order_sequences(year_num,last_seq) VALUES(?,LAST_INSERT_ID(1049)) ON DUPLICATE KEY UPDATE last_seq=LAST_INSERT_ID(last_seq+1)', [year]);
    const [[sequence]] = await connection.execute('SELECT LAST_INSERT_ID() AS sequence');
    const code = `DZ-${year}-${String(sequence.sequence).padStart(6, '0')}`;
    const id = randomUUID();
    await connection.execute("INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,total_crc,status,stock_deducted) VALUES(?,?,?,?,?,?,?,'Pendiente',1)", [id, code, customerId, name, email, String(phone || '').trim().slice(0, 40) || null, total]);
    await connection.execute('INSERT INTO order_idempotency(idempotency_key,order_id,request_hash) VALUES(?,?,?)', [idempotencyKey, id, requestHash]);
    for (const line of orderItems) await connection.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc,selection_snapshot) VALUES(?,?,?,?,?,?)', [id, line.productId, line.product.name, line.quantity, authorizedUnitPrice(line.product,line.options), JSON.stringify(line.options)]);
    for(const discount of pricing.discounts)await connection.execute('INSERT INTO order_discounts(order_id,discount_code,amount_crc) VALUES(?,?,?)',[id,discount.id,discount.amount]);
    for(const [productId,quantity] of reservationQuantities){
      const [[stock]] = await connection.execute('SELECT quantity FROM inventory_items WHERE product_id=? AND counted=1 FOR UPDATE',[productId]);
      if(!stock||Number(stock.quantity)<quantity)throw Object.assign(new Error(`No hay existencias suficientes de ${products.get(productId).name}.`),{status:409});
      const nextQuantity=Number(stock.quantity)-quantity;
      const [updated]=await connection.execute('UPDATE inventory_items SET quantity=? WHERE product_id=? AND counted=1 AND quantity>=?',[nextQuantity,productId,quantity]);
      if(!updated.affectedRows)throw Object.assign(new Error(`No hay existencias suficientes de ${products.get(productId).name}.`),{status:409});
      await connection.execute('INSERT INTO inventory_movements(product_id,user_id,previous_quantity,new_quantity,delta,reason) VALUES(?,NULL,?,?,?,?)',[productId,stock.quantity,nextQuantity,-quantity,`Reserva pedido ${code}`]);
    }
    const shipmentId = randomUUID();
    await connection.execute('INSERT INTO shipments(id,order_id,delivery_method,delivery_address,province,canton,district) VALUES(?,?,?,?,?,?,?)', [shipmentId, id, normalizedDeliveryMethod, safeRequest.deliveryAddress || null, safeRequest.province || null, safeRequest.canton || null, safeRequest.district || null]);
    await connection.execute("INSERT INTO shipment_events(shipment_id,new_status,public_description,source,idempotency_key) VALUES(?,'PENDING_PREPARATION',?,'storefront',?)", [shipmentId, publicShipmentLabel('PENDING_PREPARATION'), `order-created:${id}`]);
    const trackingToken = await issueTrackingAccess(connection, id);
    const version = process.env.PRIVACY_POLICY_VERSION || '2026-11-draft';
    for (const [type, accepted] of [['privacy', true], ['terms', true], ['marketing', Boolean(marketingAccepted)]]) await connection.execute('INSERT INTO data_consents(customer_email,consent_type,policy_version,accepted,source) VALUES(?,?,?,?,?)', [email, type, version, accepted, 'storefront-checkout']);
    const invoice = await ensureInternalOrderInvoice(connection, { id, customerId, customerName: name, customerEmail: email, customerPhoneSnapshot: String(phone || '').trim() || null, totalCRC: total });
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(NULL,\'CREATE\',\'order\',?,?)',[id,JSON.stringify({code,source:'storefront',itemCount:orderItems.length,totalCRC:total,inventoryReserved:true,invoiceNumber:invoice.invoiceNumber})]);
    await connection.commit();
    const webhook = process.env.N8N_ORDER_WEBHOOK_URL;
    if (webhook && process.env.N8N_ORDER_WEBHOOK_SECRET) fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-dropzone-hook-secret': process.env.N8N_ORDER_WEBHOOK_SECRET, 'x-dropzone-event-id': id, 'idempotency-key': id }, body: JSON.stringify({ event: 'order.created', order: { id, code, totalCRC: total, status: 'Pendiente', customerName: name, customerEmail: email, items: orderItems.map(line => ({ name: line.product.name, quantity: line.quantity })) } }), signal: AbortSignal.timeout(5000) }).catch(() => console.error('No se pudo notificar el evento de pedido a n8n.'));
    res.status(201).json({ id, code, invoiceNumber: invoice.invoiceNumber, totalCRC: total, status: 'Pendiente', paymentStatus: 'Pendiente', logisticsStatus: 'PENDING_PREPARATION', trackingToken });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') { const [[replay]] = await pool.execute('SELECT o.id,o.code,o.total_crc AS totalCRC,o.status,k.request_hash AS requestHash FROM order_idempotency k JOIN orders o ON o.id=k.order_id WHERE k.idempotency_key=?', [idempotencyKey]); if (replay) { if(replay.requestHash&&replay.requestHash!==requestHash)return res.status(409).json({message:'La clave de idempotencia ya se utilizó para otro pedido.'}); const trackingToken = await issueTrackingAccess(pool, replay.id); return res.json({ ...replay, trackingToken, replayed: true }); } }
    next(error);
  } finally { connection.release(); }
});

router.get('/tracking/:token', async (req, res, next) => {
  try {
    if (!isTrackingToken(req.params.token)) return res.status(404).json({ message: 'No se encontró un seguimiento autorizado.' });
    const [[order]] = await pool.execute("SELECT o.id,o.code,o.created_at AS createdAt,o.total_crc AS totalCRC,o.status AS orderStatus,i.invoice_number AS invoiceNumber,s.id AS shipmentId,s.current_status AS logisticsStatus,s.delivery_method AS deliveryMethod,s.estimated_delivery_at AS estimatedDeliveryAt,s.carrier,s.external_tracking_number AS externalTrackingNumber FROM tracking_access ta JOIN orders o ON o.id=ta.order_id JOIN shipments s ON s.order_id=o.id LEFT JOIN invoices i ON i.order_id=o.id AND i.status='Emitida' WHERE ta.token_hash=? AND ta.revoked_at IS NULL AND ta.expires_at>UTC_TIMESTAMP() LIMIT 1", [hashTrackingToken(req.params.token)]);
    if (!order) return res.status(404).json({ message: 'No se encontró un seguimiento autorizado.' });
    const [items] = await pool.execute('SELECT oi.product_name AS productName,oi.quantity,oi.unit_price_crc AS unitPriceCRC,p.image FROM order_items oi LEFT JOIN products p ON p.id=oi.product_id WHERE oi.order_id=? ORDER BY oi.id', [order.id]);
    const [events] = await pool.execute('SELECT new_status AS status,public_description AS description,event_timestamp AS eventTimestamp FROM shipment_events WHERE shipment_id=? ORDER BY event_timestamp,id', [order.shipmentId]);
    const trackingStatus = buildTrackingStatus({ createdAt: order.createdAt, logisticsStatus: order.logisticsStatus, orderStatus: order.orderStatus });
    res.json({ order: { code: order.code, invoiceNumber: order.invoiceNumber || null, createdAt: order.createdAt, totalCRC: Number(order.totalCRC), orderStatus: order.orderStatus, logisticsStatus: order.logisticsStatus, logisticsLabel: publicShipmentLabel(order.logisticsStatus), trackingStatus, deliveryMethod: order.deliveryMethod, estimatedDeliveryAt: order.estimatedDeliveryAt, carrier: order.carrier, externalTrackingNumber: order.externalTrackingNumber, items, events } });
  } catch (error) { next(error); }
});

export default router;
