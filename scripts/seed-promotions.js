import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const promotions = [
  { legacyKey: 'case-pair', code: 'DZ-CASES-PREMIUM', name: 'Cases Premium', template: 'CASES_PREMIUM', eyebrow: 'Combo especial', headline: 'Dos estuches, una sola elección', description: 'Elegí el modelo de iPhone y de AirPods para preparar tu combo de estuches protectores.', secondary: 'Estuche para iPhone + estuche para AirPods', priceLabel: 'Combo por', button: 'Elegir combo', image: '/images/products/estuche-iphone-azul-oscuro.webp', imageAlt: 'Estuches protectores para iPhone y AirPods', products: ['estuches-iphone', 'estuches-airpods'], price: 8000, action: 'open-bundle-selector', order: 1 },
  { legacyKey: 'airpods', code: 'DZ-AUDIO-PREMIUM', name: 'Audio Premium', template: 'AUDIO_PREMIUM', eyebrow: 'Audio premium', headline: 'AirPods 4 + tu estuche', description: 'Elegí el color de tu estuche y llevate el combo completo con tus AirPods 4.', secondary: 'AirPods 4 · estuche compatible', priceLabel: 'Combo por', button: 'Personalizar promoción', image: '/images/products/airpods-4.webp', imageAlt: 'AirPods 4 con estuche protector', products: ['airpods-4'], price: 20000, action: 'open-product', order: 2 },
  { legacyKey: 'chargers', code: 'DZ-USBC-CHARGING', name: 'USB-C Charging', template: 'USB_C_CHARGING', eyebrow: 'Carga USB-C', headline: 'La potencia que necesitás', description: 'Adaptadores y kits USB-C con opciones según el producto disponible.', secondary: 'Potencias y kits para tu día a día', priceLabel: 'Opciones desde', button: 'Ver opciones', image: '/images/products/apple-adaptador-usb-c-35w.webp', imageAlt: 'Adaptador de corriente USB-C', products: ['apple-adaptador-usb-c', 'kit-cargador-apple-35w', 'samsung-cargador-45w', 'samsung-adaptador-45w'], price: null, action: 'open-product', order: 3 },
  { legacyKey: 'power-banks', code: 'DZ-PORTABLE-ENERGY', name: 'Portable Energy', template: 'PORTABLE_ENERGY', eyebrow: 'Energía portátil', headline: 'Más batería para tu ritmo', description: 'Baterías portátiles magnéticas para iPhone con capacidades disponibles.', secondary: 'Elegí la capacidad que necesitás', priceLabel: 'Desde', button: 'Ver opciones', image: '/images/products/bateria-magnetica-5000mah.webp', imageAlt: 'Batería portátil magnética para iPhone', products: ['bateria-portatil-magnetica-iphone'], price: null, action: 'open-product', order: 4 },
  { legacyKey: 'cases-2x1', code: 'DZ-CASES-2X1', name: 'Cases Premium 2x1', template: 'CASES_PREMIUM', eyebrow: 'Cases Premium', headline: 'Promocion 2x1 en Estuches', description: 'Lleva dos estuches seleccionados para AirPods e iPhone por el precio de uno. Sujeto a revision y aprobacion humana.', secondary: 'Inventario limitado. No sustituye factura electronica oficial.', priceLabel: 'CRC 8,000', button: 'Consultar Disponibilidad', image: '/images/products/estuche-azul-oscuro.webp', imageAlt: 'Estuche azul oscuro para accesorios Apple en Drop Zone', products: ['estuches-airpods', 'estuches-iphone'], price: 8000, action: 'open-product', order: 3 },
  { legacyKey: 'airpods-style', code: 'DZ-AIRPODS-STYLE', name: 'AirPods 4 con estilo', template: 'CASES_PREMIUM', eyebrow: 'Cases Premium', headline: 'Protege tus AirPods 4 con estilo', description: 'Combina tus nuevos AirPods 4 con un estuche de alta calidad en color azul oscuro, disenado para maxima durabilidad.', secondary: 'Precio sujeto a revision humana. No incluye factura electronica oficial.', priceLabel: 'CRC 20000', button: 'Consultar disponibilidad', image: '/images/products/estuche-azul-oscuro.webp', imageAlt: 'Estuche azul oscuro para AirPods', products: ['estuches-airpods', 'airpods-4'], price: 20000, action: 'open-product', order: 2 },
  { legacyKey: 'combo-protector', code: 'DZ-COMBO-PROTECTOR', name: 'Combo Protector Drop Zone', template: 'CASES_PREMIUM', eyebrow: 'Cases Premium', headline: 'Combo Protector Drop Zone', description: 'Llevate estuche para AirPods, estuche para iPhone y AirPods 4 en una sola compra especial.', secondary: 'Sujeto a revision humana. Comprobante interno sin validez de factura electronica.', priceLabel: 'CRC 25000', button: 'Consultar Borrador', image: '/images/products/estuche-azul-oscuro.webp', imageAlt: 'Estuche azul oscuro y accesorios Drop Zone', products: ['estuches-airpods', 'estuches-iphone', 'airpods-4'], price: 25000, action: 'open-product', order: 1 },
];

try {
  await db.beginTransaction();
  await db.execute("UPDATE promotions SET active=0,status='archived' WHERE placement='exclusive-prices'");
  for (const promotion of promotions.filter((item) => ['combo-protector', 'airpods-style', 'cases-2x1'].includes(item.legacyKey))) {
    await db.execute(`INSERT INTO promotions(
      name,code,discount_percent,starts_at,ends_at,active,template_key,legacy_key,headline,description,secondary_text,
      price_label,button_text,image_url,image_alt,product_ids,price_crc,promotion_type,placement,action_type,status,source,sort_order,published_at
    ) VALUES(?, ?, 0, CURRENT_DATE(), DATE_ADD(CURRENT_DATE(),INTERVAL 365 DAY), 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 'manual', ?, NOW())
    ON DUPLICATE KEY UPDATE code=code`, [
      promotion.name, promotion.code, promotion.template, promotion.legacyKey, promotion.headline, promotion.description, promotion.secondary, promotion.priceLabel, promotion.button, promotion.image, promotion.imageAlt, JSON.stringify(promotion.products), promotion.price, 'bundle', 'exclusive-prices', promotion.action, promotion.order,
    ]);
  }
  await db.commit();
  console.log(`Promociones maestras migradas: ${promotions.length}.`);
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
