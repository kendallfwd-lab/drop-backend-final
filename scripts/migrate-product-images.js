import 'dotenv/config';
import { pool } from '../src/db.js';

try {
  await pool.query('ALTER TABLE products MODIFY COLUMN image MEDIUMTEXT NULL');
  console.log('Migración de imágenes de productos completada.');
} finally {
  await pool.end();
}
