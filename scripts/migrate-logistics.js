import 'dotenv/config';
import { pool } from '../src/db.js';
import { readFile } from 'node:fs/promises';

const statements = [
  `CREATE TABLE IF NOT EXISTS order_discounts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    discount_code VARCHAR(80) NOT NULL,
    amount_crc INT UNSIGNED NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_discount_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    UNIQUE KEY uq_order_discount (order_id, discount_code)
  )`,
  `CREATE TABLE IF NOT EXISTS shipments (
    id CHAR(36) NOT NULL PRIMARY KEY,
    order_id CHAR(36) NOT NULL UNIQUE,
    assigned_user_id BIGINT UNSIGNED NULL,
    delivery_method VARCHAR(60) NOT NULL DEFAULT 'coordination_pending',
    delivery_address VARCHAR(500) NULL,
    province VARCHAR(100) NULL,
    canton VARCHAR(100) NULL,
    district VARCHAR(100) NULL,
    carrier VARCHAR(120) NULL,
    external_tracking_number VARCHAR(180) NULL,
    shipping_cost_crc INT UNSIGNED NOT NULL DEFAULT 0,
    estimated_delivery_at DATETIME NULL,
    dispatched_at DATETIME NULL,
    delivered_at DATETIME NULL,
    current_status ENUM('PENDING_PREPARATION','PREPARING','READY_FOR_DISPATCH','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNED') NOT NULL DEFAULT 'PENDING_PREPARATION',
    version INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_shipment_order FOREIGN KEY (order_id) REFERENCES orders(id),
    CONSTRAINT fk_shipment_user FOREIGN KEY (assigned_user_id) REFERENCES users(id),
    INDEX idx_shipments_status_eta (current_status, estimated_delivery_at),
    INDEX idx_shipments_assignee (assigned_user_id, current_status)
  )`,
  `CREATE TABLE IF NOT EXISTS shipment_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    shipment_id CHAR(36) NOT NULL,
    previous_status VARCHAR(40) NULL,
    new_status VARCHAR(40) NOT NULL,
    public_description VARCHAR(300) NOT NULL,
    internal_notes VARCHAR(1000) NULL,
    actor_user_id BIGINT UNSIGNED NULL,
    source ENUM('storefront','admin','automation','system') NOT NULL DEFAULT 'system',
    event_timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    idempotency_key VARCHAR(100) NULL,
    CONSTRAINT fk_event_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
    CONSTRAINT fk_event_actor FOREIGN KEY (actor_user_id) REFERENCES users(id),
    UNIQUE KEY uq_shipment_event_idempotency (idempotency_key),
    INDEX idx_events_shipment_time (shipment_id, event_timestamp)
  )`,
  `CREATE TABLE IF NOT EXISTS tracking_access (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tracking_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    INDEX idx_tracking_expiry (expires_at, revoked_at)
  )`,
  `CREATE TABLE IF NOT EXISTS delivery_incidents (
    id CHAR(36) NOT NULL PRIMARY KEY,
    shipment_id CHAR(36) NOT NULL,
    incident_type VARCHAR(60) NOT NULL,
    public_description VARCHAR(300) NULL,
    internal_notes VARCHAR(1000) NULL,
    resolution_note VARCHAR(1000) NULL,
    status ENUM('OPEN','RESOLVED') NOT NULL DEFAULT 'OPEN',
    created_by BIGINT UNSIGNED NOT NULL,
    resolved_by BIGINT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME NULL,
    CONSTRAINT fk_incident_shipment FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
    CONSTRAINT fk_incident_creator FOREIGN KEY (created_by) REFERENCES users(id),
    CONSTRAINT fk_incident_resolver FOREIGN KEY (resolved_by) REFERENCES users(id),
    INDEX idx_incidents_status (status, created_at)
  )`,
  `CREATE TABLE IF NOT EXISTS notification_outbox (
    id CHAR(36) NOT NULL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    aggregate_id VARCHAR(120) NOT NULL,
    payload JSON NOT NULL,
    status ENUM('PENDING','PROCESSING','SENT','FAILED','CANCELLED') NOT NULL DEFAULT 'PENDING',
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    next_attempt_at DATETIME NULL,
    last_error VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_outbox_pending (status, next_attempt_at, created_at)
  )`,
];

try {
  const [[variantsColumn]] = await pool.execute("SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='variants'");
  if (!variantsColumn.total) await pool.query('ALTER TABLE products ADD COLUMN variants MEDIUMTEXT NULL AFTER gallery');
  const [[selectionOptionsColumn]] = await pool.execute("SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='selection_options'");
  if (!selectionOptionsColumn.total) await pool.query('ALTER TABLE products ADD COLUMN selection_options JSON NULL AFTER variants');
  const [[requestHashColumn]] = await pool.execute("SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='order_idempotency' AND column_name='request_hash'");
  if (!requestHashColumn.total) await pool.query('ALTER TABLE order_idempotency ADD COLUMN request_hash CHAR(64) NULL AFTER order_id');
  const catalog = JSON.parse(await readFile(new URL('../../frontend/db.json', import.meta.url), 'utf8'));
  for (const product of catalog.products || []) {
    const selectionOptions = {
      modelLabel: product.modelLabel || 'Modelo',
      models: Array.isArray(product.models) ? product.models : [],
      variantLabel: product.variantLabel || product.variantInquiryLabel || 'Opción',
      colors: Array.isArray(product.colors) ? product.colors : [],
      variants: Array.isArray(product.variants) ? product.variants.map(({ name }) => name).filter(Boolean) : [],
    };
    if (selectionOptions.models.length || selectionOptions.colors.length || selectionOptions.variants.length) {
      await pool.execute('UPDATE products SET selection_options=COALESCE(selection_options,?) WHERE id=?', [JSON.stringify(selectionOptions), product.id]);
    }
    if (selectionOptions.variants.length) {
      await pool.execute('UPDATE products SET variants=COALESCE(NULLIF(variants,\'\'),?) WHERE id=?', [JSON.stringify(product.variants), product.id]);
    }
  }
  const [[selectionColumn]]=await pool.execute("SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='order_items' AND column_name='selection_snapshot'");
  if(!selectionColumn.total)await pool.query('ALTER TABLE order_items ADD COLUMN selection_snapshot JSON NULL AFTER unit_price_crc');
  for (const statement of statements) await pool.query(statement);
  const [[resolutionColumn]]=await pool.execute("SELECT COUNT(*) AS total FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='delivery_incidents' AND column_name='resolution_note'");
  if(!resolutionColumn.total)await pool.query('ALTER TABLE delivery_incidents ADD COLUMN resolution_note VARCHAR(1000) NULL AFTER internal_notes');
  console.log('Migracion Logistics aplicada correctamente.');
} finally {
  await pool.end();
}
