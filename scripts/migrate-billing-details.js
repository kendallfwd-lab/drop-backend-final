import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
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
  await addColumn('invoices', 'customer_province', 'VARCHAR(90) NULL');
  await addColumn('invoices', 'customer_canton', 'VARCHAR(90) NULL');
  await addColumn('invoices', 'customer_district', 'VARCHAR(90) NULL');
  await addColumn('invoices', 'customer_address', 'VARCHAR(280) NULL');
  await addColumn('invoices', 'delivery_address', 'VARCHAR(280) NULL');
  await addColumn('invoices', 'delivery_notes', 'VARCHAR(500) NULL');
  await addColumn('invoices', 'payment_method', 'VARCHAR(45) NULL');
  await addColumn('invoices', 'payment_reference', 'VARCHAR(120) NULL');
  await addColumn('invoices', 'paid_at', 'DATETIME NULL');
  await addColumn('invoices', 'is_demo', 'TINYINT(1) NOT NULL DEFAULT 0');
  await db.commit();
  console.log('Migración de detalles de facturación completada.');
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
