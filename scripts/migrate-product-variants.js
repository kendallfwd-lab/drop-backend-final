import 'dotenv/config';
import { pool } from '../src/db.js';

try {
  await pool.query('ALTER TABLE products ADD COLUMN variants MEDIUMTEXT NULL');
  console.log('Variantes de color migradas.');
} catch (error) {
  if (error.code === 'ER_DUP_FIELDNAME') console.log('Variantes de color ya existen.');
  else throw error;
} finally {
  await pool.end();
}
