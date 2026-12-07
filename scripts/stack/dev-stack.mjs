import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const isWindows = process.platform === 'win32';
const npm = 'npm';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const requiredPorts = [
  { port: 5173, service: 'frontend Vite' },
  { port: 4000, service: 'API administrativa' },
  { port: 3001, service: 'API de catálogo' },
];
const services = [
  { name: 'frontend', args: ['--prefix', 'frontend', 'run', 'dev:frontend'] },
  { name: 'admin-api', args: ['--prefix', 'backend', 'run', 'dev'] },
  { name: 'catalog-api', args: ['--prefix', 'frontend', 'run', 'api:catalog'] },
];
const children = new Set();
let stopping = false;

function isPortAvailable(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
}

function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(exitCode), 500).unref();
}

async function main() {
  const unavailable = [];
  for (const item of requiredPorts) {
    if (!(await isPortAvailable(item.port))) unavailable.push(item);
  }

  if (unavailable.length) {
    console.error('No se inició Drop Zone porque hay puertos ocupados:');
    for (const item of unavailable) console.error(`- ${item.port}: ${item.service}`);
    console.error('Detené los procesos que los usan y volvé a ejecutar npm run dev.');
    process.exitCode = 1;
    return;
  }

  for (const service of services) {
    // En Windows npm es un archivo .cmd; cmd.exe evita EINVAL.
    const child = isWindows
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', [npm, ...service.args].join(' ')], { cwd: repoRoot, stdio: ['inherit', 'pipe', 'pipe'] })
      : spawn(npm, service.args, { cwd: repoRoot, stdio: ['inherit', 'pipe', 'pipe'] });
    children.add(child);
    const relay = stream => stream.on('data', chunk => process.stdout.write(`[${service.name}] ${chunk}`));
    relay(child.stdout);
    relay(child.stderr);
    child.on('exit', code => {
      children.delete(child);
      if (!stopping) {
        console.error(`[${service.name}] se detuvo inesperadamente (código ${code ?? 'desconocido'}).`);
        stop(code || 1);
      }
    });
  }
}

main().catch(error => {
  console.error('No se pudo preparar el stack local:', error.message);
  process.exitCode = 1;
});

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
