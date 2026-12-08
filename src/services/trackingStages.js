const DEFAULT_THRESHOLDS = Object.freeze({
  reviewHours: 24,
  dispatchHours: 48,
  deliveryHours: 72,
});

const estimatedStages = Object.freeze([
  { key: 'RECEIVED', label: 'Pedido recibido', message: 'Hemos recibido tu pedido correctamente. Nuestro equipo se encargará de revisar tu solicitud.', progress: 0 },
  { key: 'REVIEW', label: 'En revisión', message: 'Estamos revisando y preparando tu pedido. Pronto tendrás más información sobre el proceso de entrega.', progress: 25 },
  { key: 'IN_TRANSIT', label: 'En camino', message: 'Tu pedido se encuentra en la etapa estimada de envío. Estamos coordinando su despacho.', progress: 50 },
  { key: 'OUT_FOR_DELIVERY', label: 'Próximo a entrega', message: 'Tu pedido se encuentra en la etapa estimada de entrega. Estamos verificando la disponibilidad y coordinación logística.', progress: 75 },
]);

const confirmedMessages = Object.freeze({
  DELIVERED: { key: 'DELIVERED', label: 'Entregado', message: 'Tu pedido ha sido entregado correctamente. Gracias por confiar en DROP ZONE CR.', progress: 100 },
  DELIVERY_FAILED: { key: 'DELIVERY_FAILED', label: 'Incidencia de entrega', message: 'Se registró una incidencia con la entrega. Drop Zone está revisando el caso.', progress: 50 },
  RETURNED: { key: 'RETURNED', label: 'Devuelto', message: 'El pedido fue devuelto y requiere revisión administrativa.', progress: 25 },
});

function hoursSince(createdAt, now = new Date()) {
  const created = new Date(createdAt).getTime();
  const current = new Date(now).getTime();
  if (!Number.isFinite(created) || !Number.isFinite(current)) return 0;
  return Math.max(0, (current - created) / 3_600_000);
}

export function getEstimatedTrackingStage(createdAt, now = new Date(), thresholds = DEFAULT_THRESHOLDS) {
  const elapsedHours = hoursSince(createdAt, now);
  if (elapsedHours >= Number(thresholds.deliveryHours)) return { ...estimatedStages[3], elapsedHours };
  if (elapsedHours >= Number(thresholds.dispatchHours)) return { ...estimatedStages[2], elapsedHours };
  if (elapsedHours >= Number(thresholds.reviewHours)) return { ...estimatedStages[1], elapsedHours };
  return { ...estimatedStages[0], elapsedHours };
}

export function buildTrackingStatus({ createdAt, logisticsStatus, orderStatus, now = new Date(), thresholds = DEFAULT_THRESHOLDS }) {
  const confirmed = confirmedMessages[logisticsStatus];
  if (confirmed) return { ...confirmed, confirmed: true, elapsedHours: hoursSince(createdAt, now) };
  if (orderStatus === 'Cancelado') return { key: 'CANCELLED', label: 'Cancelado', message: 'Este pedido fue cancelado. Contactá a Drop Zone si necesitás más información.', progress: 0, confirmed: true, elapsedHours: hoursSince(createdAt, now) };
  const estimated = getEstimatedTrackingStage(createdAt, now, thresholds);
  return { ...estimated, confirmed: false, logisticsStatus };
}

export { DEFAULT_THRESHOLDS };
