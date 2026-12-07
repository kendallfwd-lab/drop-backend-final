const checks = [
  { name: 'API administrativa y MySQL', url: 'http://127.0.0.1:4000/api/health', status: 200, json: body => body?.ok === true },
  { name: 'API local de catálogo', url: 'http://127.0.0.1:3001/products', status: 200, json: Array.isArray },
  { name: 'Proxy Vite hacia el catálogo del backend', url: 'http://127.0.0.1:5173/api/catalog/products', status: 200, json: Array.isArray },
  { name: 'Protección del panel administrativo', url: 'http://127.0.0.1:5173/api/admin/products', status: 401 },
];

async function request(check) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(check.url, { signal: controller.signal });
    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('application/json') ? await response.json() : null;
    const correctStatus = response.status === check.status;
    const correctBody = !check.json || (contentType.includes('application/json') && check.json(body));
    if (!correctStatus || !correctBody) throw new Error(`respuesta inesperada: HTTP ${response.status}`);
    console.log(`✓ ${check.name}`);
  } finally {
    clearTimeout(timer);
  }
}

let failed = false;
for (const check of checks) {
  try {
    await request(check);
  } catch (error) {
    failed = true;
    console.error(`✗ ${check.name}: ${error.name === 'AbortError' ? 'tiempo de espera agotado' : error.message}`);
  }
}

if (failed) {
  console.error('\nIniciá el stack con npm run dev y revisá backend/.env, MySQL y los puertos 5173, 4000 y 3001.');
  process.exitCode = 1;
} else {
  console.log('\nStack local verificado correctamente.');
}
