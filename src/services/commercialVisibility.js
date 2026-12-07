/** Reglas compartidas para el escaparate público. MySQL conserva la fuente de verdad. */
export const PRODUCT_PUBLIC_PREDICATE = 'p.active = 1';

export function isProductPubliclyVisible(product) {
  return Number(product?.active) === 1;
}

export function isVariantPubliclyVisible(variant) {
  return variant?.visible !== false && variant?.active !== false && variant?.hidden !== true;
}
