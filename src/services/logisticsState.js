export const LOGISTICS_STATES = Object.freeze([
  'PENDING_PREPARATION', 'PREPARING', 'READY_FOR_DISPATCH', 'IN_TRANSIT',
  'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNED',
]);

const transitions = Object.freeze({
  PENDING_PREPARATION: ['PREPARING'],
  PREPARING: ['READY_FOR_DISPATCH'],
  READY_FOR_DISPATCH: ['IN_TRANSIT'],
  IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['IN_TRANSIT', 'RETURNED'],
  DELIVERED: [],
  RETURNED: [],
});

export function canTransitionShipment(current, next) {
  return current === next || Boolean(transitions[current]?.includes(next));
}

export function publicShipmentLabel(status) {
  return ({
    PENDING_PREPARATION: 'Pedido recibido', PREPARING: 'Preparando pedido',
    READY_FOR_DISPATCH: 'Listo para enviar', IN_TRANSIT: 'En camino',
    OUT_FOR_DELIVERY: 'En reparto', DELIVERED: 'Entregado',
    DELIVERY_FAILED: 'Incidencia de entrega', RETURNED: 'Devuelto',
  })[status] || 'Estado en revision';
}

