import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { getIntegrationDatabaseConfig } from './integrationDatabaseConfig.js';

const config = getIntegrationDatabaseConfig();
const schema = (await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'))
  .replace(/\bdrop_zone\b/g, config.database)
  .replace(new RegExp(`^CREATE DATABASE IF NOT EXISTS ${config.database}[^;]*;\\s*`, 'm'), '')
  .replace(new RegExp(`^USE ${config.database};\\s*`, 'm'), '');
const connection = await mysql.createConnection({
  host: config.host,
  port: config.port,
  database: config.database,
  user: config.user,
  password: config.password,
  multipleStatements: true,
});

try {
  await connection.query(schema);
  console.log(`Esquema base de integración aplicado a ${config.database}.`);
} finally {
  await connection.end();
}
