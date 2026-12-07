import { Router } from 'express';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRoles('admin', 'colaborador', 'auditor'));
const knowledgeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../knowledge');
const stopWords = new Set(['que','cual','cuales','cuanto','cuantos','cuanta','cuantas','hay','como','para','por','con','del','las','los','una','uno','unos','unas','the','and','this','that','drop','zone','pagina','tienda','actual','actualmente','informacion','datos','decime','dime','muestra','ver','quiero','necesito','favor','sobre','me','mi','un','el','la','de','en','se','estan','esta','están','está','tengo','tenemos','tiene','tienen','tienen','activo','activos','debo','deben','deberia','deberian','hacen','hacer','necesita','necesitan','reposicion','agotados','agotado','bajo','baja','catalogo','producto','productos','inventario','existencias','stock','venta','ventas','vendimos','vendido','vendidos','falta','faltan','reponer','disponibles','disponible','hay','unidad','unidades','cantidad','cantidades','semana','semanal','mes','mensual','hoy','dia','dias','dia','ultimos','últimos','periodo','registrado','registrados','actuales','actual','fecha','cuenta','quiero','puedo','existen','existe','son','mostrar','lista','listar','numero','numero','total','resumen','informarme','informacion','información','sin','conteo','confirmado','confirmada','confirmados','minimo','minima','mínimo','mínima','bajo','baja','niveles','cuenta','faltante','faltantes','cobrada','cobrado','cobradas','cobrados']);
const clean = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const formatMoney = value => `₡${new Intl.NumberFormat('es-CR', { maximumFractionDigits: 0 }).format(Number(value || 0))}`;
const formatNumber = value => new Intl.NumberFormat('es-CR').format(Number(value || 0));
const tokensFor = value => [...new Set(clean(value).match(/[a-z0-9]{3,}/g) || [])].filter(token => !stopWords.has(token)).slice(0, 8);
const dateAtCostaRicaStart = (isoDate) => new Date(`${isoDate}T00:00:00-06:00`);
const costaRicaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (isoDate, amount) => { const date = dateAtCostaRicaStart(isoDate); date.setUTCDate(date.getUTCDate() + amount); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date); };

async function findKnowledge(query) {
  let files;
  try { files = await readdir(knowledgeRoot, { withFileTypes: true }); } catch { return []; }
  const searchable = files.filter(entry => entry.isFile() && entry.name.toLowerCase() !== 'readme.md' && ['.md', '.txt', '.json', '.csv'].includes(path.extname(entry.name).toLowerCase())).slice(0, 50);
  const terms = tokensFor(query);
  const matches = [];
  for (const entry of searchable) {
    const fullPath = path.resolve(knowledgeRoot, entry.name);
    if (!fullPath.startsWith(`${knowledgeRoot}${path.sep}`)) continue;
    let content;
    try { const { size } = await stat(fullPath); if (size > 500_000) continue; content = await readFile(fullPath, 'utf8'); } catch { continue; }
    const lines = content.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    let score = 0;
    const excerpts = [];
    for (const line of lines) {
      const normalized = clean(line);
      const hitCount = terms.reduce((sum, term) => sum + (normalized.includes(term) ? 1 : 0), 0);
      if (hitCount) { score += hitCount; if (excerpts.length < 3) excerpts.push(line.slice(0, 500)); }
    }
    if (score) matches.push({ name: entry.name, score, excerpts });
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 3);
}

async function inventoryAnswer(question) {
  const terms = tokensFor(question);
  const params = [];
  const filter = terms.length ? ` AND (${terms.map(() => '(LOWER(p.name) LIKE ? OR LOWER(i.sku) LIKE ? OR LOWER(p.category) LIKE ?)').join(' OR ')})` : '';
  for (const term of terms) params.push(`%${term}%`, `%${term}%`, `%${term}%`);
  const [[summary]] = await pool.execute(`SELECT COUNT(*) AS products,COALESCE(SUM(CASE WHEN i.counted=1 THEN i.quantity ELSE 0 END),0) AS units,SUM(i.counted=1 AND i.quantity=0) AS outOfStock,SUM(i.counted=1 AND i.quantity<=i.min_stock) AS lowStock,SUM(i.counted=0) AS uncounted FROM inventory_items i JOIN products p ON p.id=i.product_id WHERE p.active=1`);
  const [items] = await pool.execute(`SELECT p.name,i.sku,i.quantity,i.min_stock AS minStock,i.counted FROM inventory_items i JOIN products p ON p.id=i.product_id WHERE p.active=1${filter} ORDER BY (i.counted=1 AND i.quantity<=i.min_stock) DESC,p.name LIMIT 15`, params);
  const normalized = clean(question);
  const matching = /sin conteo|no confirmado/.test(normalized) ? items.filter(item => Number(item.counted) !== 1) : /agotad|sin stock|no hay/.test(normalized) ? items.filter(item => Number(item.counted) === 1 && Number(item.quantity) === 0) : /bajo|minimo|minima|reponer|falta/.test(normalized) ? items.filter(item => Number(item.counted) === 1 && Number(item.quantity) <= Number(item.minStock)) : terms.length ? items : items.filter(item => Number(item.counted) === 1 && Number(item.quantity) <= Number(item.minStock));
  const rows = matching.length ? matching.map(item => `• ${item.name} (${item.sku}): ${Number(item.counted) === 1 ? `${formatNumber(item.quantity)} disponibles, mínimo ${formatNumber(item.minStock)}${Number(item.quantity) <= Number(item.minStock) ? ' — requiere reposición' : ''}` : 'sin conteo confirmado'}`).join('\n') : 'No hay productos que coincidan con la consulta.';
  return { answer: `Inventario actual (solo productos activos):\n• Productos con inventario: ${formatNumber(summary.products)}\n• Unidades contadas: ${formatNumber(summary.units)}\n• Bajo mínimo: ${formatNumber(summary.lowStock || 0)}\n• Agotados confirmados: ${formatNumber(summary.outOfStock || 0)}\n• Sin conteo confirmado: ${formatNumber(summary.uncounted || 0)}\n\n${rows}\n\nLas existencias marcadas “sin conteo” no se consideran disponibilidad confirmada.`, sources: ['MySQL · Catálogo e inventario'], demo: await isDemo() };
}

async function isDemo() {
  try { const [[row]] = await pool.execute("SELECT setting_value FROM app_settings WHERE setting_key='demo_mode'"); return row?.setting_value === 'true'; } catch { return false; }
}

async function salesAnswer(question) {
  const normalized = clean(question);
  const today = costaRicaToday();
  const tomorrow = addDays(today, 1);
  let start = null;
  let period = 'acumulado';
  if (/hoy|dia de hoy/.test(normalized)) { start = dateAtCostaRicaStart(today); period = 'hoy'; }
  else if (/mes|mensual/.test(normalized)) { start = dateAtCostaRicaStart(`${today.slice(0, 7)}-01`); period = 'este mes'; }
  else if (/semana|7 dias|ultimos dias/.test(normalized)) { start = dateAtCostaRicaStart(addDays(today, -6)); period = 'últimos 7 días'; }
  let sql = "SELECT COUNT(*) AS orderCount,COALESCE(SUM(total_crc),0) AS orderValue,COALESCE(SUM(CASE WHEN status IN ('Pagado','Preparación','Despachado','Entregado') THEN total_crc ELSE 0 END),0) AS paidRevenue,SUM(status='Pendiente') AS pending,SUM(status='Pagado') AS paid,SUM(status='Preparación') AS preparing,SUM(status='Despachado') AS dispatched,SUM(status='Entregado') AS delivered,SUM(status='Cancelado') AS canceled FROM orders WHERE status<>'Cancelado'";
  const params = [];
  if (start) { sql += ' AND created_at>=? AND created_at<?'; params.push(start, dateAtCostaRicaStart(tomorrow)); }
  const [[stats]] = await pool.execute(sql, params);
  let answer = `Ventas ${period}:\n• Pedidos no cancelados: ${formatNumber(stats.orderCount)}\n• Valor de pedidos no cancelados: ${formatMoney(stats.orderValue)}\n• Ventas con pago registrado: ${formatMoney(stats.paidRevenue)}\n• Pendientes de pago: ${formatNumber(stats.pending || 0)}\n• Pagados: ${formatNumber(stats.paid || 0)}\n• En preparación: ${formatNumber(stats.preparing || 0)}\n• Despachados: ${formatNumber(stats.dispatched || 0)}\n• Entregados: ${formatNumber(stats.delivered || 0)}\n\nEl total es ingreso bruto registrado, no utilidad. Los pedidos cancelados se excluyen.`;
  if (/mas vendido|más vendido|mas se vend|más se vend|top producto/.test(normalized)) {
    const timeClause = start ? ' AND o.created_at>=? AND o.created_at<?' : '';
    const queryParams = start ? [start, dateAtCostaRicaStart(tomorrow)] : [];
    const [top] = await pool.execute(`SELECT oi.product_name AS name,SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status IN ('Pagado','Preparación','Despachado','Entregado')${timeClause} GROUP BY oi.product_name ORDER BY units DESC LIMIT 5`, queryParams);
    answer += `\n\nProductos más vendidos${period !== 'acumulado' ? ` (${period})` : ''}:\n${top.length ? top.map((item, index) => `${index + 1}. ${item.name}: ${formatNumber(item.units)} unidades`).join('\n') : 'Todavía no hay ventas registradas.'}`;
  }
  return { answer, sources: ['MySQL · Pedidos y ventas'], demo: await isDemo() };
}

async function productsAnswer(question) {
  const terms = tokensFor(question);
  const filter = terms.length ? `AND (${terms.map(() => '(LOWER(p.name) LIKE ? OR LOWER(p.category) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(i.sku) LIKE ?)').join(' OR ')})` : '';
  const params = terms.flatMap(term => [`%${term}%`, `%${term}%`, `%${term}%`, `%${term}%`]);
  const [items] = await pool.execute(`SELECT p.name,p.category,p.price_crc AS priceCRC,p.active,i.sku,i.quantity,i.min_stock AS minStock,i.counted FROM products p LEFT JOIN inventory_items i ON i.product_id=p.id WHERE p.active=1 ${filter} ORDER BY p.featured DESC,p.display_order,p.name LIMIT 15`, params);
  if (!items.length) return { answer: 'No encontré productos activos que coincidan. Probá con el nombre, la categoría o el SKU.', sources: ['MySQL · Catálogo'], demo: await isDemo() };
  return { answer: `Productos encontrados (${items.length}):\n${items.map(item => `• ${item.name} · ${item.category} · ${formatMoney(item.priceCRC)} · SKU ${item.sku || 'sin SKU'} · ${Number(item.counted) === 1 ? `${formatNumber(item.quantity)} disponibles` : 'existencias sin confirmar'}`).join('\n')}`, sources: ['MySQL · Catálogo e inventario'], demo: await isDemo() };
}

async function orderLookupAnswer(question) {
  const code = String(question).toUpperCase().match(/DZ[- ]?\d{3,5}(?![-\d])/)?.[0]?.replace(' ', '-');
  if (!code) return null;
  const normalizedCode = code.includes('-') ? code : code.replace(/^DZ/, 'DZ-');
  const [[order]] = await pool.execute("SELECT id,code,status,total_crc AS totalCRC,created_at AS createdAt FROM orders WHERE code=? LIMIT 1", [normalizedCode]);
  if (!order) return { answer: `No encontré el pedido ${normalizedCode}. Revisa el código y vuelve a consultarlo.`, sources: ['MySQL · Pedidos'], demo: await isDemo() };
  const [items] = await pool.execute('SELECT product_name AS name,quantity FROM order_items WHERE order_id=? ORDER BY id', [order.id]);
  return { answer: `Pedido ${order.code}:\n• Estado: ${order.status}\n• Total: ${formatMoney(order.totalCRC)}\n• Fecha: ${new Date(order.createdAt).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' })}\n• Productos: ${items.length ? items.map(item => `${item.name} × ${formatNumber(item.quantity)}`).join(', ') : 'sin productos asociados'}\n\nNo incluyo información personal del cliente en el chat.`, sources: ['MySQL · Pedido y detalle'], demo: await isDemo() };
}

async function invoiceAnswer(question) {
  const match = clean(question).match(/dz-\d{4}-\d{3,}/i)?.[0]?.toUpperCase();
  if (match) {
    const [[invoice]] = await pool.execute('SELECT invoice_number AS invoiceNumber,order_id AS orderId,subtotal_crc AS subtotalCRC,tax_crc AS taxCRC,total_crc AS totalCRC,status,issued_at AS issuedAt FROM invoices WHERE invoice_number=? LIMIT 1', [match]);
    if (!invoice) return { answer: `No encontré el comprobante interno ${match}.`, sources: ['MySQL · Comprobantes internos'], demo: await isDemo() };
    return { answer: `Comprobante interno ${invoice.invoiceNumber}:\n• Estado: ${invoice.status}\n• Subtotal: ${formatMoney(invoice.subtotalCRC)}\n• Impuesto registrado: ${formatMoney(invoice.taxCRC)}\n• Total: ${formatMoney(invoice.totalCRC)}\n• Emitido: ${new Date(invoice.issuedAt).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' })}\n\nEste documento es interno y no sustituye la factura electrónica oficial de Hacienda.`, sources: ['MySQL · Comprobantes internos'], demo: await isDemo() };
  }
  const [[stats]] = await pool.execute("SELECT COUNT(*) AS invoices,SUM(status='Emitida') AS issued,SUM(status='Anulada') AS voided,COALESCE(SUM(CASE WHEN status='Emitida' THEN total_crc ELSE 0 END),0) AS issuedTotal FROM invoices");
  return { answer: `Comprobantes internos registrados:\n• Total: ${formatNumber(stats.invoices)}\n• Emitidos: ${formatNumber(stats.issued || 0)}\n• Anulados: ${formatNumber(stats.voided || 0)}\n• Total de comprobantes emitidos: ${formatMoney(stats.issuedTotal)}\n\nEl módulo no es una integración de factura electrónica de Hacienda.`, sources: ['MySQL · Comprobantes internos'], demo: await isDemo() };
}

async function businessAnswer(question) {
  const text = clean(question);
  if (/dz-\d{4}-\d{4,}/.test(text)) return invoiceAnswer(question);
  const orderResult = await orderLookupAnswer(question);
  if (orderResult) return orderResult;
  if (/factura|comprobante/.test(text)) return invoiceAnswer(question);
  if (/inventario|existencias|stock|reponer|reposicion|necesita|falt|no hay|agotad|disponib|quedan|cuantos hay|cuantas hay|sin conteo|unidad|cuantos.*producto|cuantas.*unidad|bajo.*minimo|minimo|stock.*bajo|bajo.*stock/.test(text)) return inventoryAnswer(question);
  if (/venta|vend|ingreso|recaud|pedido|orden|mas vendido/.test(text)) return salesAnswer(question);
  if (/promocion|descuento|codigo promocional|cupon/.test(text)) {
    const [items] = await pool.execute('SELECT name,code,discount_percent AS discountPercent,starts_at AS startsAt,ends_at AS endsAt,active FROM promotions WHERE active=1 AND starts_at<=CURRENT_DATE() AND ends_at>=CURRENT_DATE() ORDER BY starts_at DESC LIMIT 20');
    return { answer: items.length ? `Promociones vigentes:\n${items.map(item => `• ${item.name}: código ${item.code}, ${Number(item.discountPercent)}% de descuento (del ${new Date(item.startsAt).toLocaleDateString('es-CR')} al ${new Date(item.endsAt).toLocaleDateString('es-CR')}).`).join('\n')}` : 'No hay promociones vigentes registradas en la base de datos.', sources: ['MySQL · Promociones'], demo: await isDemo() };
  }
  if (/cliente|comprador/.test(text)) {
    const [[row]] = await pool.execute('SELECT COUNT(*) AS customers FROM customers');
    return { answer: `La base de datos tiene ${formatNumber(row.customers)} clientes registrados. No muestro datos personales en el resumen del chat.`, sources: ['MySQL · Clientes (conteo agregado)'], demo: await isDemo() };
  }
  if (/politica|privacidad|termino|devolucion|garantia|envio|entrega|reembolso|regla/.test(text)) {
    const matches = await findKnowledge(question);
    return { answer: matches.length ? matches.map(match => `${match.name}\n${match.excerpts.join('\n')}`).join('\n\n') : 'No encontré una política cargada que responda eso. Agregá el documento aprobado en `backend/knowledge/` como archivo `.md` o `.txt`; el chat lo indexa al consultar. No voy a inventar reglas de la empresa.', sources: matches.map(match => `Documento · ${match.name}`), demo: await isDemo() };
  }
  if (/pagina|página|sitio|configuracion|configuración|sistema|seccion|sección|modulo|módulo/.test(text)) {
    const matches = await findKnowledge(question);
    return { answer: matches.length ? matches.map(match => `${match.name}\n${match.excerpts.join('\n')}`).join('\n\n') : 'Puedo consultar el catálogo, precios, stock, productos agotados o sin conteo, ventas, pedidos, promociones y clientes agregados. También consulto las políticas que se guarden en `backend/knowledge/` como Markdown o texto. No encontré documentos de página que coincidan con esta pregunta.', sources: matches.map(match => `Documento · ${match.name}`), demo: await isDemo() };
  }
  return productsAnswer(question);
}

router.post('/query', async (req, res, next) => {
  try {
    const question = String(req.body?.message || '').trim();
    if (!question || question.length > 1200) return res.status(400).json({ message: 'Escribí una consulta de hasta 1.200 caracteres.' });
    const result = await businessAnswer(question);
    delete result.demo;
    res.json({ ...result, mode: 'database-and-documents', answeredAt: new Date().toISOString() });
  } catch (error) { next(error); }
});

export default router;
