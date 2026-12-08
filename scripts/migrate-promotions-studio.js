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
  interactive_config: 'JSON NULL',
};

try {
  for (const [name, definition] of Object.entries(columns)) {
    const [found] = await db.query(`SHOW COLUMNS FROM promotions LIKE '${name}'`);
    if (!found.length) await db.execute(`ALTER TABLE promotions ADD COLUMN ${name} ${definition}`);
  }
  await db.execute('CREATE INDEX idx_promotions_public ON promotions(status,active,starts_at,ends_at,sort_order)');
  await db.execute(`CREATE TABLE IF NOT EXISTS promotion_assets (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    promotion_id BIGINT UNSIGNED NOT NULL,
    filename VARCHAR(180) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    size_bytes INT UNSIGNED NOT NULL,
    image_data LONGTEXT NOT NULL,
    alt_text VARCHAR(220) NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_promotion_assets_promotion FOREIGN KEY (promotion_id) REFERENCES promotions(id) ON DELETE CASCADE,
    INDEX idx_promotion_assets_promotion (promotion_id, created_at)
  )`);
  await db.execute(`CREATE TABLE IF NOT EXISTS promotion_versions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    promotion_id BIGINT UNSIGNED NOT NULL,
    version_number INT UNSIGNED NOT NULL,
    reason VARCHAR(80) NOT NULL DEFAULT 'manual',
    snapshot JSON NOT NULL,
    created_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_promotion_versions_promotion FOREIGN KEY (promotion_id) REFERENCES promotions(id) ON DELETE CASCADE,
    UNIQUE KEY uq_promotion_version (promotion_id, version_number),
    INDEX idx_promotion_versions_promotion (promotion_id, created_at)
  )`);
} catch (error) {
  if (error.code !== 'ER_DUP_KEYNAME') throw error;
} finally {
  await db.end();
}

console.log('Migración de AI Promotion Studio completada.');
