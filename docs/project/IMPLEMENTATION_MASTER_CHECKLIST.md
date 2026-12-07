# Drop Zone CR - plan maestro verificable

Este checklist traduce los Prompt Master de Logistics y AI Marketing Studio a entregables comprobables. Un elemento solo puede marcarse como terminado cuando existe codigo, prueba y evidencia de integracion.

## Auditoría arquitectónica (2026-12-06)

- [x] Rama `main`, cambios locales y estructura inspeccionados sin descartar cambios preexistentes.
- [x] Backend: 29/29 pruebas aprobadas; incluye backoff del outbox y contrato del workflow n8n.
- [x] Integración aislada: 1/1 flujo HTTP aprobado con MySQL 8.4; checkout concurrente, Logistics y Marketing.
- [x] Frontend: 69/69 pruebas aprobadas.
- [x] Checkout, estados legacy, facturación interna, inventario, roles, Gemini y workflows n8n existentes localizados.
- [x] MySQL local confirmado como `drop_zone`; migraciones aditivas de Logistics y Marketing aplicadas y verificadas.
- [x] Arquitectura y brechas registradas en [ARCHITECTURE_AUDIT_2026-12-06.md](./ARCHITECTURE_AUDIT_2026-12-06.md).
- [x] Build de producción frontend completado tras los cambios de esta fase.
- [x] Revisión responsive visual de Entregas y Marketing a 320, 390, 768 y 1280 px; fixtures temporales de navegador, sin escritura en MySQL.
- [x] Migraciones ejecutadas dos veces y rutas de checkout, Logistics y Marketing verificadas en `drop_zone_integration_test`; la CLI bloquea la base comercial.
- [ ] Verificación de respaldo/restauración de base de datos pendiente.

## Evidencia de la fase actual

- Checkout: validación de opciones, precio servidor, clave idempotente ligada al contenido y reserva de stock dentro de la transacción; pruebas unitarias e integración aislada verifican repetición, clave reutilizada con distinto contenido, doble envío concurrente, reserva única y hash del token de rastreo. No se escribió en la base comercial.
- Catálogo: la API publica la configuración persistida de modelos, colores y variantes; la migración carga valores iniciales del catálogo JSON sin sobrescribir variantes u opciones ya existentes.
- Base local: creadas y comprobadas las tablas logísticas/marketing, y las columnas `products.selection_options`, `order_items.selection_snapshot` y `order_idempotency.request_hash`.
- La integración aislada verifica checkout repetido y concurrente con la misma clave, y que solo descuente inventario una vez. No se ha probado una copia/restauración de la base.
- Smoke tests de solo lectura contra el backend activo: `/api/health` devolvió 200 y las rutas protegidas de Logistics y Marketing devolvieron 401 sin sesión. No se consultaron pedidos ni datos personales.
- La cuenta MySQL configurada no puede crear esquemas (`ER_DBACCESS_DENIED_ERROR`). Con autorización del usuario se preparó `drop_zone_integration_test` en un contenedor MySQL 8.4 publicado solo en loopback; al terminar se verificaron cero fixtures y se eliminó el contenedor. No se escribió en la base compartida.
- Logistics: Entregas incluye vista Kanban con transiciones permitidas por estado, filtros, asignaciones e incidencias. Pruebas HTTP con MySQL aislado cubren control de roles, redacción de datos para auditoría, carrera de versiones (un éxito y un conflicto), separación del estado del pedido, asignación, incidencia, auditoría y outbox.
- Marketing: existe API protegida para versiones de marca, campañas borrador, planes creativos, sugerencias de copy con Gemini, aprobación humana, exportación SVG determinista con precio del catálogo y programación en un calendario interno. Pruebas aisladas cubren creación, aprobación por rol, programación/cancelación, outbox y bloqueo de exportación si cambia el precio. No se publica en redes.
- Outbox: worker con eventos permitidos, entrega al menos una vez, clave de idempotencia estable, HTTPS obligatorio salvo loopback, reintentos exponenciales y límite de intentos. El workflow `05-outbox-events.json` solo valida y confirma recepción; está inactivo y no envía mensajes ni publica. No hay deduplicación persistente para acciones externas; cualquier efecto futuro debe deduplicar por `eventId`. La confirmación de pedido mantiene un webhook independiente opcional, sin incluir el token de rastreo.
- Configuración externa: se confirmó que no hay URL/secreto del webhook de eventos, instancia n8n escuchando en loopback ni variables de Meta/WhatsApp configuradas. Ningún webhook ni publicación fue activado.
- Tracking público revalida el estado cada minuto y al recuperar foco; una orden sintética de la base aislada verificó el token, su hash persistido y el endpoint público. No se utilizó un pedido real.

## Logistics

- [ ] Checkout registra el pedido antes de abrir WhatsApp.
- [ ] Precio, visibilidad, variante y existencias se validan en servidor.
- [ ] Reserva/descuento de inventario transaccional e idempotente.
- [ ] Estados comercial, financiero y logistico separados.
- [ ] Transiciones logisticas centralizadas y con control de concurrencia.
- [ ] Envio, eventos, incidencias, acceso de rastreo y outbox persistentes.
- [ ] Permisos por accion validados en backend.
- [ ] Administracion `Entregas`: indicadores, tabla, kanban y detalle.
- [ ] Pagina publica `Rastrear pedido` con token de alta entropia.
- [ ] Historial publico minimizado, sin notas internas ni PII innecesaria.
- [ ] Polling controlado y revalidacion al recuperar foco.
- [ ] Comprobante interno vinculado; nunca presentado como factura fiscal.
- [ ] Agente logistico limitado a herramientas autorizadas.
- [ ] Workflows n8n idempotentes para creacion, estados, atrasos, entrega y errores.
- [ ] Pruebas de BOLA, enumeracion, doble envio, concurrencia y fallos externos.

## AI Marketing Studio

- [ ] Brand DNA persistente y versionado con recursos oficiales.
- [ ] Contexto de marca determinista para cada solicitud de Gemini.
- [ ] Estudio creativo sincronizado: chat, lienzo y configuracion.
- [ ] Catalogo de formatos 9:16, 4:5, 1:1 y banner existente.
- [ ] Renderizador determinista que protege logo, producto, precio y tipografia.
- [ ] Edicion conversacional parcial con historial de versiones.
- [ ] Validacion de dimensiones, precio, vigencia, contraste y zonas seguras.
- [ ] Biblioteca persistente, busqueda, archivo, papelera y restauracion.
- [ ] Trabajos de generacion con estados reales, cuotas y reintentos acotados.
- [ ] Campanas, calendario y aprobacion humana obligatoria.
- [ ] Compartir manual real; sin fingir adjuntos o publicaciones.
- [ ] Meta/WhatsApp solo mediante APIs oficiales y credenciales autorizadas.
- [ ] Workflows n8n para aprobacion, programacion, vencimiento, precio y fallos.
- [ ] Pruebas de identidad, dimensiones, persistencia, cambios comerciales y errores.

El checklist queda deliberadamente sin marcar hasta verificar cada flujo de extremo a extremo; el estado parcial implementado se describe arriba.

## Puertas de entrega

- [x] Migraciones probadas dos veces en un esquema MySQL aislado; respaldo/restauración siguen pendientes.
- [ ] Pruebas unitarias, integracion, contrato, seguridad y regresion aprobadas.
- [x] Prueba visual responsive en escritorio, tableta y móvil (fixtures temporales; no valida integración con MySQL).
- [x] Variables externas documentadas sin secretos.
- [ ] Plan de rollback y respaldo verificados.
- [ ] Publicacion/despliegue autorizados expresamente.

