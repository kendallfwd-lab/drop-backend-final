export function getIntegrationDatabaseConfig(env = process.env) {
  const host = String(env.DB_HOST || '').toLowerCase();
  const port = Number(env.DB_PORT);
  const database = String(env.DB_NAME || '');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)
    || !Number.isInteger(port) || port <= 1024 || port === 3306
    || !/^[a-z0-9_]+_integration_test$/i.test(database)) {
    throw new Error('Las pruebas de integración requieren un esquema *_integration_test en loopback y un puerto no estándar.');
  }
  if (!env.DB_USER) throw new Error('Configura DB_USER para la base aislada de integración.');
  return { host, port, database, user: env.DB_USER, password: env.DB_PASSWORD || '' };
}
