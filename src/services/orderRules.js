const transitions={
  Pendiente:['Pendiente','Pagado','Cancelado'],
  Pagado:['Pagado','Preparación'],
  'Preparación':['Preparación','Despachado','Cancelado'],
  Despachado:['Despachado','Entregado'],
  Entregado:['Entregado'],
  Cancelado:['Cancelado'],
};
export function canTransitionOrder(current,next){return Boolean(transitions[current]?.includes(next))}
