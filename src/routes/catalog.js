import { Router } from 'express';
import { pool } from '../db.js';
import { PRODUCT_PUBLIC_PREDICATE, isVariantPubliclyVisible } from '../services/commercialVisibility.js';

const router = Router();
const parseJson = (value, fallback = []) => { if (value && typeof value === 'object') return value; try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } };
const validHex = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : '#CBD5E1';
const pendingColor = value => !value || /^color\s*\d+$/i.test(String(value).trim()) || /^(imagen|chatgpt|copia|captura)/i.test(String(value).trim());
const usableId = value => { const id = String(value || '').trim(); return Boolean(id) && !id.startsWith('data:') && id.length <= 160; };
const hiddenCategorySet = async () => {
  try {
    const [[setting]] = await pool.execute("SELECT setting_value AS value FROM app_settings WHERE setting_key='catalog_category_visibility'");
    const value = setting?.value ? JSON.parse(setting.value) : {};
    return new Set(Object.entries(value).filter(([, visible]) => visible === false).map(([category]) => category.toLowerCase()));
  } catch { return new Set(); }
};

router.get('/products', async (_req, res, next) => {
  try {
    const [items] = await pool.execute(`
      SELECT p.id, p.name, p.category, p.price_crc AS priceCRC, p.image, p.gallery, p.variants, p.selection_options AS selectionOptions, p.features,
        p.description AS shortDescription, p.featured, p.display_order AS displayOrder,
        i.sku, i.quantity AS stock
      FROM products p
      LEFT JOIN inventory_items i ON i.product_id = p.id
      WHERE ${PRODUCT_PUBLIC_PREDICATE}
      ORDER BY p.featured DESC, p.display_order, p.name
    `);
    const hiddenCategories = await hiddenCategorySet();
    res.json(items.filter((item) => !hiddenCategories.has(String(item.category || '').toLowerCase())).map(item => {
      const images = parseJson(item.gallery);
      const storedVariants = parseJson(item.variants);
      const selectionOptions = parseJson(item.selectionOptions, {});
      const usedGalleryIds = new Set();
      const gallery = (Array.isArray(images) ? images : []).map((rawImage, index) => {
        const image = typeof rawImage === 'string' ? { id: `${item.id}-image-${index + 1}`, url: rawImage } : rawImage || {};
        const candidateId = usableId(image.id) ? String(image.id) : `${item.id}-image-${index + 1}`;
        const id = !usedGalleryIds.has(candidateId) ? candidateId : `${item.id}-image-${index + 1}`;
        usedGalleryIds.add(id);
        return { id, name: image.name || `Vista ${index + 1}`, image: image.url || image.image || '', variantId: image.variantId || null };
      }).filter(image => image.image);
      const usedVariantIds = new Set();
      const variants = (Array.isArray(storedVariants) ? storedVariants : []).filter(isVariantPubliclyVisible).map((rawVariant, index) => {
        const variant = rawVariant || {};
        const image = variant.image || variant.primaryImage?.url || variant.primaryImage || '';
        const imageId = variant.imageId || variant.primaryImageId || (image ? gallery.find(entry => entry.image === image)?.id : null) || `${item.id}-image-${index + 1}`;
        const name = pendingColor(variant.colorName || variant.name) ? 'Pendiente de revisión' : String(variant.colorName || variant.name).trim();
        const imageIds = Array.isArray(variant.imageIds) && variant.imageIds.length ? variant.imageIds : [imageId];
        const candidateId = usableId(variant.id) ? String(variant.id) : `${item.id}-variant-${index + 1}`;
        variant.id = !usedVariantIds.has(candidateId) ? candidateId : `${item.id}-variant-${index + 1}`;
        usedVariantIds.add(variant.id);
        return { ...variant, id: variant.id || `${item.id}-variant-${index + 1}`, imageId, imageIds, image, name, colorName: name, colorHex: validHex(variant.colorHex || variant.hex), hex: validHex(variant.colorHex || variant.hex), requiresReview: Boolean(variant.requiresReview || name === 'Pendiente de revisión') };
      }).filter(variant => variant.image || variant.imageIds.length);
      const variantColors = variants.filter(variant => variant.image).map(variant => ({ id: variant.id, name: variant.colorName, image: variant.image, imageId: variant.imageId, imageIds: variant.imageIds, hex: variant.colorHex, requiresReview: variant.requiresReview }));
      const colors = variantColors.length ? variantColors : (Array.isArray(selectionOptions.colors) ? selectionOptions.colors : []).map((color, index) => typeof color === 'string' ? { id: `${item.id}-color-${index + 1}`, name: color } : ({ id: color.id || `${item.id}-color-${index + 1}`, ...color }));
      const storedFeatures = parseJson(item.features);
      const features = storedFeatures.length || !/dualsense|control.*ps5/i.test(`${item.id} ${item.name}`)
        ? storedFeatures
        : [
          { label: 'Retroalimentaci\u00f3n h\u00e1ptica para una respuesta m\u00e1s inmersiva', icon: 'sparkles', verified: true },
          { label: 'Gatillos adaptativos con resistencia din\u00e1mica en juegos compatibles', icon: 'package', verified: true },
          { label: 'Micr\u00f3fono integrado y altavoz para comunicaci\u00f3n durante la partida', icon: 'audio', verified: true },
          { label: 'Conector de audio de 3,5 mm para aud\u00edfonos compatibles', icon: 'headphones', verified: true },
          { label: 'Sensor de movimiento y controles ergon\u00f3micos para PS5', icon: 'bluetooth', verified: true },
          { label: 'Conexi\u00f3n inal\u00e1mbrica y carga mediante USB-C', icon: 'battery', verified: true },
        ];
      return { ...item, ...selectionOptions, selectionOptions, models: Array.isArray(selectionOptions.models) ? selectionOptions.models : [], modelLabel: selectionOptions.modelLabel || 'Modelo', variantLabel: selectionOptions.variantLabel || 'Opción', gallery, colors, colorConfigurable: colors.length > 0, variants, features, priceCRC: Number(item.priceCRC), featured: Boolean(item.featured), stock: Number(item.stock ?? 0) };
    }));
  } catch (error) { next(error); }
});

export default router;
