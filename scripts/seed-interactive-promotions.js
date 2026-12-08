import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const parse = value => {
  try { return value && typeof value === 'object' ? value : JSON.parse(value || '[]'); } catch { return []; }
};

try {
  const [promotions] = await db.execute("SELECT id,legacy_key AS legacyKey,product_ids AS productIds FROM promotions WHERE legacy_key IS NOT NULL");
  for (const promotion of promotions) {
    const productIds = parse(promotion.productIds).map(String);
    const configProductIds = promotion.legacyKey === 'airpods' ? [...new Set([...productIds, 'estuches-airpods'])] : productIds;
    const [products] = await db.query('SELECT id,name,selection_options AS selectionOptions FROM products WHERE id IN (?)', [configProductIds.length ? configProductIds : ['']]);
    const groups = products.map((product, index) => ({
      id: `${product.id}-group`,
      label: product.name,
      productId: product.id,
      required: true,
      models: parse(product.selectionOptions).models || [],
      colors: (parse(product.selectionOptions).colors || []).map((color, colorIndex) => ({ id: `${product.id}-color-${colorIndex + 1}`, name: color.name, hex: color.hex || null, image: color.image || null, active: true })),
      components: [
        { id: `${product.id}-model`, type: 'model-selector', label: 'Modelo', visible: true, required: true },
        { id: `${product.id}-color`, type: 'color-selector', label: 'Color', visible: true, required: true },
        { id: `${product.id}-image`, type: 'product-image', label: 'Vista previa', visible: true, required: false },
      ],
      sortOrder: index,
    }));
    const config = {
      schemaVersion: 1,
      title: promotion.legacyKey === 'case-pair' ? 'Personaliza tu combo' : promotion.legacyKey === 'airpods' ? 'Personaliza tu promocion' : 'Personaliza tu seleccion',
      description: 'Selecciona las opciones disponibles antes de consultar disponibilidad.',
      groups,
      showSummary: true,
      action: { type: 'whatsapp', label: 'Consultar disponibilidad', message: 'Quiero consultar esta promocion.' },
    };
    await db.execute('UPDATE promotions SET interactive_config=COALESCE(interactive_config,?) WHERE id=?', [JSON.stringify(config), promotion.id]);
  }
  console.log(`Configuraciones interactivas preparadas: ${promotions.length}.`);
} finally {
  await db.end();
}
