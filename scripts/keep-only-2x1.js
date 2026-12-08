import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

try {
  await db.execute(`UPDATE promotions
    SET active = CASE WHEN id = 20 THEN 1 ELSE 0 END,
        status = CASE WHEN id = 20 THEN 'published' ELSE 'archived' END,
        sort_order = CASE WHEN id = 20 THEN 1 ELSE sort_order END
    WHERE placement = 'exclusive-prices'`);
  const [rows] = await db.execute(`SELECT id, headline, active, status
    FROM promotions WHERE placement = 'exclusive-prices' ORDER BY active DESC, id`);
  console.table(rows);
} finally {
  await db.end();
}
