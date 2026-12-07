import 'dotenv/config';
import { pool } from '../src/db.js';
try {
  await pool.query('ALTER TABLE products ADD COLUMN features MEDIUMTEXT NULL');
  console.log('Características de productos migradas.');
} catch (error) {
  if (error.code === 'ER_DUP_FIELDNAME') console.log('Características ya existen.');
  else throw error;
} finally { await pool.end(); }
