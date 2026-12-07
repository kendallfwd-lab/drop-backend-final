CREATE DATABASE IF NOT EXISTS drop_zone CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE drop_zone;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','colaborador','cliente','auditor') NOT NULL DEFAULT 'cliente',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(120) NOT NULL PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(100) NOT NULL DEFAULT 'Tecnología',
  price_crc INT UNSIGNED NOT NULL DEFAULT 0,
  cost_crc INT UNSIGNED NOT NULL DEFAULT 0,
  image VARCHAR(600) NULL,
  gallery MEDIUMTEXT NULL,
  variants MEDIUMTEXT NULL,
  selection_options JSON NULL,
  features MEDIUMTEXT NULL,
  description TEXT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  featured TINYINT(1) NOT NULL DEFAULT 0,
  display_order INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id VARCHAR(120) NOT NULL UNIQUE,
  sku VARCHAR(120) NOT NULL UNIQUE,
  quantity INT NOT NULL DEFAULT 0,
  min_stock INT UNSIGNED NOT NULL DEFAULT 3,
  counted TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventory_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id VARCHAR(120) NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  previous_quantity INT NOT NULL,
  new_quantity INT NOT NULL,
  delta INT NOT NULL,
  reason VARCHAR(240) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_movement_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_movement_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  email VARCHAR(190) NULL,
  phone VARCHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_customer_email (email)
);

CREATE TABLE IF NOT EXISTS orders (
  id CHAR(36) NOT NULL PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  customer_id BIGINT UNSIGNED NULL,
  customer_name VARCHAR(140) NOT NULL,
  customer_email VARCHAR(190) NULL,
  customer_phone_snapshot VARCHAR(40) NULL,
  status ENUM('Pendiente','Pagado','Preparación','Despachado','Entregado','Cancelado') NOT NULL DEFAULT 'Pendiente',
  total_crc INT UNSIGNED NOT NULL DEFAULT 0,
  stock_deducted TINYINT(1) NOT NULL DEFAULT 0,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_orders_created_status (created_at, status),
  CONSTRAINT fk_order_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  product_id VARCHAR(120) NULL,
  product_name VARCHAR(180) NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  unit_price_crc INT UNSIGNED NOT NULL,
  selection_snapshot JSON NULL,
  CONSTRAINT fk_item_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_product FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS invoice_sequences (
  year_num SMALLINT UNSIGNED PRIMARY KEY,
  last_seq INT UNSIGNED NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS order_sequences (
  year_num SMALLINT UNSIGNED PRIMARY KEY,
  last_seq INT UNSIGNED NOT NULL DEFAULT 1048
);

CREATE TABLE IF NOT EXISTS order_idempotency (
  idempotency_key VARCHAR(80) NOT NULL PRIMARY KEY,
  order_id CHAR(36) NOT NULL UNIQUE,
  request_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_idempotency_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS invoices (
  id CHAR(36) NOT NULL PRIMARY KEY,
  invoice_number VARCHAR(24) NOT NULL UNIQUE,
  order_id CHAR(36) NULL UNIQUE,
  customer_id BIGINT UNSIGNED NULL,
  customer_name VARCHAR(140) NOT NULL,
  customer_email VARCHAR(190) NULL,
  customer_phone_snapshot VARCHAR(40) NULL,
  whatsapp_recipient VARCHAR(40) NULL,
  whatsapp_recipient_source VARCHAR(40) NULL,
  subtotal_crc INT UNSIGNED NOT NULL,
  tax_crc INT UNSIGNED NOT NULL,
  total_crc INT UNSIGNED NOT NULL,
  status ENUM('Emitida','Anulada') NOT NULL DEFAULT 'Emitida',
  payment_status ENUM('Pendiente','Parcial','Pagado') NOT NULL DEFAULT 'Pendiente',
  origin ENUM('manual','pedido','ia') NOT NULL DEFAULT 'manual',
  currency CHAR(3) NOT NULL DEFAULT 'CRC',
  notes TEXT NULL,
  verification_code CHAR(36) NULL,
  template_version VARCHAR(40) NOT NULL DEFAULT 'dropzone-internal-v1',
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_invoice_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_invoice_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  invoice_id CHAR(36) NOT NULL,
  product_id VARCHAR(120) NULL,
  sku VARCHAR(120) NULL,
  product_name VARCHAR(180) NOT NULL,
  description VARCHAR(500) NULL,
  quantity DECIMAL(12,3) NOT NULL DEFAULT 1,
  unit_price_crc DECIMAL(12,2) NOT NULL DEFAULT 0,
  discount_crc DECIMAL(12,2) NOT NULL DEFAULT 0,
  tax_rate DECIMAL(5,2) NOT NULL DEFAULT 13.00,
  line_total_crc DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_invoice_item_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_invoice_item_product FOREIGN KEY (product_id) REFERENCES products(id),
  INDEX idx_invoice_items_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS invoice_documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  invoice_id CHAR(36) NOT NULL,
  document_type ENUM('html','svg','png','pdf') NOT NULL,
  file_name VARCHAR(180) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size BIGINT UNSIGNED NULL,
  width_px INT UNSIGNED NULL,
  height_px INT UNSIGNED NULL,
  content_hash CHAR(64) NULL,
  template_version VARCHAR(40) NOT NULL DEFAULT 'dropzone-internal-v1',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_invoice_document_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  INDEX idx_invoice_documents_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS invoice_delivery_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  invoice_id CHAR(36) NOT NULL,
  channel ENUM('whatsapp') NOT NULL,
  recipient VARCHAR(40) NULL,
  recipient_source VARCHAR(40) NULL,
  format ENUM('message','svg','png','pdf') NOT NULL DEFAULT 'message',
  status ENUM('prepared','queued','accepted','sent','delivered','read','failed','cancelled') NOT NULL DEFAULT 'prepared',
  provider_message_id VARCHAR(180) NULL,
  attempt_number INT UNSIGNED NOT NULL DEFAULT 1,
  error_message VARCHAR(500) NULL,
  initiated_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_invoice_delivery_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_invoice_delivery_user FOREIGN KEY (initiated_by) REFERENCES users(id),
  INDEX idx_invoice_delivery_invoice (invoice_id, created_at)
);

CREATE TABLE IF NOT EXISTS promotions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  code VARCHAR(40) NOT NULL UNIQUE,
  discount_percent DECIMAL(5,2) NOT NULL,
  starts_at DATE NOT NULL,
  ends_at DATE NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  template_key VARCHAR(40) NOT NULL DEFAULT 'CASES_PREMIUM',
  legacy_key VARCHAR(80) NULL,
  headline VARCHAR(180) NULL,
  description VARCHAR(500) NULL,
  secondary_text VARCHAR(220) NULL,
  price_label VARCHAR(50) NULL,
  button_text VARCHAR(70) NULL,
  image_url VARCHAR(500) NULL,
  image_alt VARCHAR(220) NULL,
  image_gallery JSON NULL,
  product_ids JSON NULL,
  price_crc DECIMAL(12,2) NULL,
  promotion_type VARCHAR(40) NOT NULL DEFAULT 'discount',
  placement VARCHAR(60) NOT NULL DEFAULT 'exclusive-prices',
  action_type VARCHAR(50) NOT NULL DEFAULT 'open-product',
  status ENUM('draft','scheduled','published','paused','archived') NOT NULL DEFAULT 'draft',
  archived_from_status ENUM('draft','scheduled','published','paused') NULL,
  source ENUM('manual','ai','migrated') NOT NULL DEFAULT 'manual',
  sort_order INT NOT NULL DEFAULT 0,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(120) NULL,
  details JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ai_agent_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  agent_name VARCHAR(80) NOT NULL,
  input_summary VARCHAR(500) NOT NULL,
  output_summary TEXT NULL,
  model VARCHAR(100) NOT NULL,
  success TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ai_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS data_rights_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_email VARCHAR(190) NOT NULL,
  request_type ENUM('access','rectification','deletion') NOT NULL,
  details VARCHAR(1000) NULL,
  status ENUM('Pendiente de verificación','En revisión','Resuelta','Rechazada') NOT NULL DEFAULT 'Pendiente de verificación',
  identity_verified TINYINT(1) NOT NULL DEFAULT 0,
  resolution_note VARCHAR(1000) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  INDEX idx_data_rights_status (status,created_at)
);

CREATE TABLE IF NOT EXISTS data_consents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  customer_email VARCHAR(190) NOT NULL,
  consent_type ENUM('privacy','terms','marketing') NOT NULL,
  policy_version VARCHAR(40) NOT NULL,
  accepted TINYINT(1) NOT NULL,
  captured_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source VARCHAR(80) NOT NULL DEFAULT 'storefront',
  INDEX idx_consent_email (customer_email,captured_at)
);

CREATE TABLE IF NOT EXISTS exchange_rate_cache (
  base_currency CHAR(3) NOT NULL,
  quote_currency CHAR(3) NOT NULL,
  rate DECIMAL(16,6) NOT NULL,
  provider VARCHAR(100) NOT NULL,
  provider_updated_at VARCHAR(80) NULL,
  fetched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (base_currency,quote_currency)
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value VARCHAR(300) NOT NULL
);
