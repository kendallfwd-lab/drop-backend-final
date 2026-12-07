import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const columns = {
  template_key: "VARCHAR(40) NOT NULL DEFAULT 'CASES_PREMIUM'",
  legacy_key: 'VARCHAR(80) NULL',
  headline: 'VARCHAR(180) NULL',
  description: 'VARCHAR(500) NULL',
  secondary_text: 'VARCHAR(220) NULL',
  price_label: 'VARCHAR(50) NULL',
  button_text: 'VARCHAR(70) NULL',
  image_url: 'VARCHAR(500) NULL',
  image_alt: 'VARCHAR(220) NULL',
  image_gallery: 'JSON NULL',
  product_ids: 'JSON NULL',
  price_crc: 'DECIMAL(12,2) NULL',
  promotion_type: "VARCHAR(40) NOT NULL DEFAULT 'discount'",
  placement: "VARCHAR(60) NOT NULL DEFAULT 'exclusive-prices'",
  action_type: "VARCHAR(50) NOT NULL DEFAULT 'open-product'",
  status: "ENUM('draft','scheduled','published','paused','archived') NOT NULL DEFAULT 'draft'",
  archived_from_status: "ENUM('draft','scheduled','published','paused') NULL",
  source: "ENUM('manual','ai','migrated') NOT NULL DEFAULT 'manual'",
  sort_order: 'INT NOT NULL DEFAULT 0',
  published_at: 'DATETIME NULL',
};

try {
  for (const [name, definition] of Object.entries(columns)) {
    const [found] = await db.query(`SHOW COLUMNS FROM promotions LIKE '${name}'`);
    if (!found.length) await db.execute(`ALTER TABLE promotions ADD COLUMN ${name} ${definition}`);
  }
  await db.execute('CREATE INDEX idx_promotions_public ON promotions(status,active,starts_at,ends_at,sort_order)');
} catch (error) {
  if (error.code !== 'ER_DUP_KEYNAME') throw error;
} finally {
  await db.end();
}

console.log('Migración de AI Promotion Studio completada.');
