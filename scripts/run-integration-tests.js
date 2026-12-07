import 'dotenv/config';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getIntegrationDatabaseConfig } from './integrationDatabaseConfig.js';

getIntegrationDatabaseConfig();
const backendDirectory = fileURLToPath(new URL('../', import.meta.url));
const child = spawn(process.execPath, ['--test', 'test/databaseIntegration.test.js'], {
  cwd: backendDirectory,
  env: { ...process.env, RUN_DB_INTEGRATION_TESTS: '1' },
  stdio: 'inherit',
});

child.once('error', error => {
  console.error('No se pudieron iniciar las pruebas de integración.', error);
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  if (signal) {
    console.error(`Las pruebas de integración terminaron por la señal ${signal}.`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});
