import { Router } from 'express';
import { pool } from '../db.js';
import { PRODUCT_PUBLIC_PREDICATE } from '../services/commercialVisibility.js';

const router = Router();

router.get('/assets/:id', async (req, res, next) => {
  try {
    const [[asset]] = await pool.execute(`SELECT a.mime_type AS mimeType, a.image_data AS imageData
      FROM promotion_assets a JOIN promotions p ON p.id=a.promotion_id
      WHERE a.id=? AND p.active=1 AND p.status='published' AND p.starts_at<=CURRENT_DATE() AND p.ends_at>=CURRENT_DATE()`, [req.params.id]);
    if (!asset) return res.status(404).json({ message: 'Imagen no encontrada.' });
    const encoded = String(asset.imageData).split(',')[1] || '';
    res.set('Content-Type', asset.mimeType);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(encoded, 'base64'));
  } catch (error) { next(error); }
});

function parseProducts(value) {
  if (Array.isArray(value)) return value;
  try { return JSON.parse(value || '[]'); } catch { return []; }
}

router.get('/active', async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(`SELECT id,legacy_key AS legacyKey,template_key AS templateKey,headline,description,
      secondary_text AS secondaryText,price_label AS priceLabel,button_text AS buttonText,image_url AS imageUrl,image_alt AS imageAlt,image_gallery AS imageGallery,
      product_ids AS productIds,price_crc AS priceCRC,promotion_type AS promotionType,placement,action_type AS actionType,interactive_config AS interactiveConfig,sort_order AS sortOrder,source
      FROM promotions WHERE active=1 AND status='published' AND starts_at<=CURRENT_DATE() AND ends_at>=CURRENT_DATE()
      ORDER BY sort_order ASC, published_at DESC, id ASC`);
    const referencedIds = [...new Set(rows.flatMap((row) => parseProducts(row.productIds).map(String)))];
    const visibleIds = new Set();
    if (referencedIds.length) {
      const [visibleProducts] = await pool.execute(`SELECT p.id FROM products p WHERE ${PRODUCT_PUBLIC_PREDICATE} AND p.id IN (${referencedIds.map(() => '?').join(',')})`, referencedIds);
      visibleProducts.forEach((product) => visibleIds.add(String(product.id)));
    }
    const eligibleRows = rows.filter((row) => {
      const productIds = parseProducts(row.productIds).map(String);
      return productIds.length === 0 || productIds.every((id) => visibleIds.has(id));
    });
    // Una promoción administrada reemplaza el bloque estático con su mismo legacyKey.
    // Esto mantiene drafts, pausadas y archivadas fuera del escaparate hasta publicar.
    const [hidden] = await pool.execute("SELECT legacy_key AS legacyKey FROM promotions WHERE source='migrated' AND legacy_key IS NOT NULL");
    res.json({ items: eligibleRows.map((row) => ({ ...row, productIds: parseProducts(row.productIds), imageGallery: parseProducts(row.imageGallery), interactiveConfig: typeof row.interactiveConfig === 'object' ? row.interactiveConfig : (() => { try { return row.interactiveConfig ? JSON.parse(row.interactiveConfig) : null; } catch { return null; } })(), priceCRC: row.priceCRC == null ? null : Number(row.priceCRC) })), hiddenLegacyKeys: hidden.map((row) => row.legacyKey) });
  } catch (error) { next(error); }
});

export default router;
