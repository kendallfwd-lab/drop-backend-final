import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { pool } from '../src/db.js';

const demoRows = [
  { code: 'DEMO-ENT-001', name: 'María Solano', email: 'demo.entregas.1@dropzone.local', status: 'Pagado', logistics: 'PENDING_PREPARATION', note: 'Pedido de prueba recibido.' },
  { code: 'DEMO-ENT-002', name: 'Carlos Vargas', email: 'demo.entregas.2@dropzone.local', status: 'Pagado', logistics: 'PREPARING', note: 'Preparación iniciada por inventario.' },
  { code: 'DEMO-ENT-003', name: 'Andrea Jiménez', email: 'demo.entregas.3@dropzone.local', status: 'Despachado', logistics: 'IN_TRANSIT', note: 'Envío entregado al transportista.' },
  { code: 'DEMO-ENT-004', name: 'Luis Rojas', email: 'demo.entregas.4@dropzone.local', status: 'Entregado', logistics: 'DELIVERED', note: 'Entrega demo completada.' },
];

try {
  const [[operator]] = await pool.execute("SELECT id FROM users WHERE enabled=1 AND role IN ('admin','colaborador') ORDER BY role='admin' DESC,id LIMIT 1");
  if (!operator) throw new Error('Creá primero una cuenta administrativa o de colaborador.');
  const [products] = await pool.execute('SELECT id,name,price_crc AS priceCRC FROM products WHERE active=1 ORDER BY display_order,id LIMIT 4');
  if (!products.length) throw new Error('No hay productos activos para crear datos demo.');

  for (const [index, row] of demoRows.entries()) {
    const [[existing]] = await pool.execute('SELECT id FROM orders WHERE code=?', [row.code]);
    if (existing) continue;
    const product = products[index % products.length];
    const customerId = (await pool.execute('INSERT INTO customers(name,email,phone) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)', [row.name, row.email, `8888${String(index + 1).padStart(4, '0')}`]))[0].insertId;
    const orderId = randomUUID();
    const total = Number(product.priceCRC || 0);
    await pool.execute('INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,status,total_crc,stock_deducted,is_demo) VALUES(?,?,?,?,?,?,?, ?,0,1)', [orderId, row.code, customerId, row.name, row.email, `8888${String(index + 1).padStart(4, '0')}`, row.status, total]);
    await pool.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,?,?)', [orderId, product.id, product.name, 1, total]);
    const shipmentId = randomUUID();
    await pool.execute('INSERT INTO shipments(id,order_id,assigned_user_id,delivery_method,delivery_address,province,canton,district,estimated_delivery_at,current_status,version) VALUES(?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL ? DAY),?,1)', [shipmentId, orderId, operator.id, 'coordination_pending', 'Dirección demo, no usar para envíos reales', 'Puntarenas', 'Puntarenas', 'El Roble', index + 1, row.logistics]);
    await pool.execute('INSERT INTO shipment_events(shipment_id,previous_status,new_status,public_description,internal_notes,actor_user_id,source,idempotency_key) VALUES(?,?,?,?,?,?,\'system\',?)', [shipmentId, null, row.logistics, row.note, 'Registro de demostración local.', operator.id, `demo:${row.code}`]);
    if (row.logistics === 'IN_TRANSIT') await pool.execute('INSERT INTO delivery_incidents(id,shipment_id,incident_type,public_description,internal_notes,created_by) VALUES(?,?,?,?,?,?)', [randomUUID(), shipmentId, 'DEMO', 'Incidencia de prueba para validar la bandeja de entregas.', 'No requiere atención real.', operator.id]);
  }
  console.log('Datos demo de entregas cargados. Códigos: DEMO-ENT-001 a DEMO-ENT-004.');
} finally {
  await pool.end();
}
