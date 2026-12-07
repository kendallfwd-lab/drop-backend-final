import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  timezone: 'Z',
});

try {
  await db.beginTransaction();
  const [[before]] = await db.execute('SELECT COUNT(*) AS total, COALESCE(SUM(is_demo=1),0) AS markedDemo FROM orders');
  await db.execute('UPDATE orders SET is_demo=0 WHERE is_demo<>0');
  await db.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('demo_mode','false') ON DUPLICATE KEY UPDATE setting_value='false'");
  await db.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('data_mode','operational') ON DUPLICATE KEY UPDATE setting_value='operational'");
  const [[after]] = await db.execute('SELECT COUNT(*) AS total, COALESCE(SUM(is_demo=1),0) AS markedDemo FROM orders');
  await db.commit();
  console.log(`Migración completada: ${before.total} pedidos conservados; ${before.markedDemo} registros promovidos a datos operativos.`);
  console.log(`Estado final: ${after.markedDemo} pedidos marcados como demo.`);
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
