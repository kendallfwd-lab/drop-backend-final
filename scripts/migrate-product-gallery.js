import 'dotenv/config';
import { pool } from '../src/db.js';
try { await pool.query('ALTER TABLE products ADD COLUMN gallery MEDIUMTEXT NULL'); console.log('Galería de productos migrada.'); }
catch (error) { if (error.code === 'ER_DUP_FIELDNAME') console.log('Galería ya existe.'); else throw error; }
finally { await pool.end(); }
