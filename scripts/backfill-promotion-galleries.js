import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

const parse = (value) => { try { return Array.isArray(value) ? value : JSON.parse(value || '[]'); } catch { return []; } };
try {
  const [promotions] = await db.query('SELECT id, product_ids AS productIds, image_gallery AS imageGallery FROM promotions');
  let updated = 0;
  for (const promotion of promotions) {
    if (parse(promotion.imageGallery).length) continue;
    const productIds = parse(promotion.productIds).map(String).filter(Boolean);
    if (!productIds.length) continue;
    const [products] = await db.query(`SELECT image, gallery FROM products WHERE id IN (${productIds.map(() => '?').join(',')})`, productIds);
    const images = [];
    for (const product of products) {
      if (product.image) images.push(product.image);
      for (const image of parse(product.gallery)) images.push(typeof image === 'string' ? image : image?.image);
    }
    const unique = [...new Set(images.filter(Boolean))].slice(0, 8);
    if (unique.length) {
      await db.execute('UPDATE promotions SET image_gallery=?, image_url=COALESCE(image_url, ?) WHERE id=?', [JSON.stringify(unique), unique[0], promotion.id]);
      updated += 1;
    }
  }
  console.log(`Galerías de promociones sincronizadas: ${updated}.`);
} finally {
  await db.end();
}
