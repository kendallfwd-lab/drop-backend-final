import 'dotenv/config';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  timezone: 'Z',
});

const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(new Date()));
let phoneCount = 0;
let orderCount = 0;

try {
  await db.beginTransaction();
  const [customers] = await db.execute('SELECT id, name, email, phone FROM customers ORDER BY id FOR UPDATE');
  const [products] = await db.execute('SELECT id, name, price_crc AS priceCRC FROM products WHERE active=1 ORDER BY display_order, id');
  if (!products.length) throw new Error('No hay productos activos para crear pedidos. Ejecuta primero la carga de catálogo.');

  await db.execute('INSERT INTO order_sequences(year_num,last_seq) VALUES(?,0) ON DUPLICATE KEY UPDATE year_num=VALUES(year_num)', [year]);

  for (const customer of customers) {
    if (!customer.phone) {
      const phone = String(60000000 + ((Number(customer.id) * 7919) % 3999999));
      await db.execute('UPDATE customers SET phone=? WHERE id=?', [phone, customer.id]);
      phoneCount += 1;
    }

    const [[existing]] = await db.execute('SELECT COUNT(*) AS total FROM orders WHERE customer_id=? AND status<>\'Cancelado\'', [customer.id]);
    if (Number(existing.total) > 0) continue;

    const orderTotal = 1 + (Number(customer.id) % 3);
    for (let index = 0; index < orderTotal; index += 1) {
      const product = products[(Number(customer.id) + index) % products.length];
      const quantity = 1 + ((Number(customer.id) + index) % 2);
      const total = Number(product.priceCRC) * quantity;
      await db.execute('UPDATE order_sequences SET last_seq=LAST_INSERT_ID(last_seq+1) WHERE year_num=?', [year]);
      const [[sequence]] = await db.execute('SELECT LAST_INSERT_ID() AS value');
      const code = `DZ-${String(sequence.value).padStart(4, '0')}`;
      const orderId = crypto.randomUUID();
      const status = ['Pagado', 'Entregado', 'Preparación'][index % 3];
      const createdAt = new Date(Date.now() - ((Number(customer.id) + index) * 86400000));
      await db.execute(
        'INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,status,total_crc,stock_deducted,is_demo,created_at) VALUES(?,?,?,?,?,?,?, ?,0,0,?)',
        [orderId, code, customer.id, customer.name, customer.email || null, customer.phone || null, status, total, createdAt],
      );
      await db.execute(
        'INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,?,?)',
        [orderId, product.id, product.name, quantity, product.priceCRC],
      );
      orderCount += 1;
    }
  }

  await db.commit();
  const [[summary]] = await db.execute(`
    SELECT COUNT(*) AS customers,
      COALESCE(SUM(phone IS NULL OR phone=''),0) AS withoutPhone,
      COALESCE(SUM((SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id AND o.status<>'Cancelado')=0),0) AS withoutOrders
    FROM customers c
  `);
  console.log(JSON.stringify({ phoneCount, orderCount, final: summary }));
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
