import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  multipleStatements: true,
});

const hasColumn = async (table, column) => {
  const [[row]] = await db.execute(
    'SELECT COUNT(*) AS present FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name=?',
    [table, column],
  );
  return Number(row.present) > 0;
};

const addColumn = async (table, column, definition) => {
  if (!(await hasColumn(table, column))) await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
};

try {
  await db.beginTransaction();
  await addColumn('orders', 'customer_phone_snapshot', 'VARCHAR(40) NULL');
  await addColumn('invoices', 'customer_phone_snapshot', 'VARCHAR(40) NULL');
  await addColumn('invoices', 'whatsapp_recipient', 'VARCHAR(40) NULL');
  await addColumn('invoices', 'whatsapp_recipient_source', "VARCHAR(40) NULL");
  await addColumn('invoices', 'template_version', "VARCHAR(40) NOT NULL DEFAULT 'dropzone-internal-v1'");
  await db.query(`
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
    )
  `);
  await db.query(`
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
    )
  `);
  await db.query('UPDATE orders o LEFT JOIN customers c ON c.id=o.customer_id SET o.customer_phone_snapshot=c.phone WHERE o.customer_phone_snapshot IS NULL AND c.phone IS NOT NULL');
  await db.query('UPDATE invoices i LEFT JOIN orders o ON o.id=i.order_id LEFT JOIN customers c ON c.id=COALESCE(i.customer_id,o.customer_id) SET i.customer_phone_snapshot=COALESCE(i.customer_phone_snapshot,o.customer_phone_snapshot,c.phone), i.whatsapp_recipient=COALESCE(i.whatsapp_recipient,o.customer_phone_snapshot,c.phone), i.whatsapp_recipient_source=CASE WHEN COALESCE(o.customer_phone_snapshot,c.phone) IS NOT NULL THEN \'order_snapshot\' ELSE i.whatsapp_recipient_source END WHERE i.customer_phone_snapshot IS NULL OR i.whatsapp_recipient IS NULL');
  await db.commit();
  console.log('Migración de facturación y entregas completada: snapshots, documentos e historial WhatsApp disponibles.');
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
