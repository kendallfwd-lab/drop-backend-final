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
  await db.query('ALTER TABLE invoices MODIFY order_id CHAR(36) NULL');
  await addColumn('invoices', 'customer_id', 'BIGINT UNSIGNED NULL');
  await addColumn('invoices', 'payment_status', "ENUM('Pendiente','Parcial','Pagado') NOT NULL DEFAULT 'Pendiente'");
  await addColumn('invoices', 'origin', "ENUM('manual','pedido','ia') NOT NULL DEFAULT 'manual'");
  await addColumn('invoices', 'currency', "CHAR(3) NOT NULL DEFAULT 'CRC'");
  await addColumn('invoices', 'notes', 'TEXT NULL');
  await addColumn('invoices', 'verification_code', "CHAR(36) NULL");
  await db.query("UPDATE invoices SET verification_code=UUID() WHERE verification_code IS NULL");
  // Existing order invoices created by older code may not have a verification code yet.
  // Keep this column nullable during the compatibility window; new manual invoices always set it.
  await db.query('ALTER TABLE invoices MODIFY verification_code CHAR(36) NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS invoice_items (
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
  )`);
  await db.query("UPDATE invoices SET origin='pedido' WHERE order_id IS NOT NULL AND origin='manual'");
  await db.commit();
  console.log('Migración de facturación completada: facturas manuales, líneas y metadatos disponibles.');
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
