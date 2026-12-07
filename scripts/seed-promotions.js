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
];

try {
  await db.beginTransaction();
  for (const promotion of promotions) {
    await db.execute(`INSERT INTO promotions(
      name,code,discount_percent,starts_at,ends_at,active,template_key,legacy_key,headline,description,secondary_text,
      price_label,button_text,image_url,image_alt,product_ids,price_crc,promotion_type,placement,action_type,status,source,sort_order,published_at
    ) VALUES(?, ?, 0, CURRENT_DATE(), DATE_ADD(CURRENT_DATE(),INTERVAL 365 DAY), 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 'migrated', ?, NOW())
    ON DUPLICATE KEY UPDATE name=VALUES(name),template_key=VALUES(template_key),legacy_key=VALUES(legacy_key),headline=VALUES(headline),description=VALUES(description),secondary_text=VALUES(secondary_text),price_label=VALUES(price_label),button_text=VALUES(button_text),image_url=VALUES(image_url),image_alt=VALUES(image_alt),product_ids=VALUES(product_ids),price_crc=VALUES(price_crc),promotion_type=VALUES(promotion_type),placement=VALUES(placement),action_type=VALUES(action_type),source='migrated',sort_order=VALUES(sort_order),published_at=published_at`, [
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
