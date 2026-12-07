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

const localParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
const year = Number(localParts.find(x => x.type === 'year').value);
const month = Number(localParts.find(x => x.type === 'month').value) - 1;
const day = Number(localParts.find(x => x.type === 'day').value);
const todayStart = new Date(Date.UTC(year, month, day, 6));
const tomorrowStart = new Date(todayStart.getTime() + 86400000);
const yesterdayStart = new Date(todayStart.getTime() - 86400000);

try {
  await db.beginTransaction();
  const [[today]] = await db.execute('SELECT COUNT(*) AS total FROM orders WHERE created_at>=? AND created_at<?', [todayStart, tomorrowStart]);
  const [[yesterday]] = await db.execute('SELECT COUNT(*) AS total FROM orders WHERE created_at>=? AND created_at<?', [yesterdayStart, todayStart]);
  if (Number(today.total) < 6 || Number(yesterday.total) < 3) {
    const [customers] = await db.execute('SELECT id,name,email,phone FROM customers ORDER BY id LIMIT 9');
    const [products] = await db.execute('SELECT id,name,price_crc AS priceCRC FROM products WHERE active=1 ORDER BY display_order,id LIMIT 9');
    await db.execute('INSERT INTO order_sequences(year_num,last_seq) VALUES(?,0) ON DUPLICATE KEY UPDATE year_num=VALUES(year_num)', [year]);
    const needed = Math.max(0, 6 - Number(today.total));
    for (let index = 0; index < needed; index += 1) {
      const customer = customers[index % customers.length];
      const product = products[index % products.length];
      const quantity = 1 + (index % 2);
      await db.execute('UPDATE order_sequences SET last_seq=LAST_INSERT_ID(last_seq+1) WHERE year_num=?', [year]);
      const [[sequence]] = await db.execute('SELECT LAST_INSERT_ID() AS value');
      const orderId = crypto.randomUUID();
      const createdAt = new Date(todayStart.getTime() + (9 + index * 2) * 3600000);
      const total = Number(product.priceCRC) * quantity;
      await db.execute('INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,status,total_crc,stock_deducted,is_demo,created_at) VALUES(?,?,?,?,?,?,?, ?,0,0,?)', [orderId, `DZ-${String(sequence.value).padStart(4, '0')}`, customer.id, customer.name, customer.email, customer.phone, index % 3 === 0 ? 'Pagado' : 'Pendiente', total, createdAt]);
      await db.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,?,?)', [orderId, product.id, product.name, quantity, product.priceCRC]);
    }
    const yesterdayNeeded = Math.max(0, 3 - Number(yesterday.total));
    for (let index = 0; index < yesterdayNeeded; index += 1) {
      const customer = customers[(index + 6) % customers.length];
      const product = products[(index + 3) % products.length];
      await db.execute('UPDATE order_sequences SET last_seq=LAST_INSERT_ID(last_seq+1) WHERE year_num=?', [year]);
      const [[sequence]] = await db.execute('SELECT LAST_INSERT_ID() AS value');
      const orderId = crypto.randomUUID();
      const createdAt = new Date(yesterdayStart.getTime() + (11 + index * 3) * 3600000);
      const total = Number(product.priceCRC);
      await db.execute('INSERT INTO orders(id,code,customer_id,customer_name,customer_email,customer_phone_snapshot,status,total_crc,stock_deducted,is_demo,created_at) VALUES(?,?,?,?,?,?,?, ?,0,0,?)', [orderId, `DZ-${String(sequence.value).padStart(4, '0')}`, customer.id, customer.name, customer.email, customer.phone, 'Entregado', total, createdAt]);
      await db.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,?,?)', [orderId, product.id, product.name, 1, product.priceCRC]);
    }
  }
  await db.commit();
  console.log(`Actividad del dashboard lista: hoy=${today.total}, ayer=${yesterday.total}.`);
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
