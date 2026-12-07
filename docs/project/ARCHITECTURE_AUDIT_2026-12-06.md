# Drop Zone Logistics y Marketing Studio — auditoría de arquitectura

## Alcance y entorno revisado

- Repositorio y rama: `kendallfwd-lab/Drop_Zone`, rama `main`.
- La raíz de trabajo ya contenía cambios locales para Logistics y Marketing; se conservaron y se revisaron antes de continuar.
- Frontend: `frontend/`, React 19, Vite, rutas públicas en `frontend/src/routes/AppRoutes.jsx`.
- Backend: `backend/`, Express, `mysql2/promise`, autenticación por cookie JWT HttpOnly.
- Base local: MySQL `drop_zone`. Las tablas nuevas aún no estaban instaladas durante la auditoría; las migraciones aditivas se aplicaron después y se verificó la presencia de las tablas y columnas previstas.
- Automatizaciones existentes: cuatro JSON de n8n en `backend/n8n/workflows/`; los workflows exportados no equivalen a instancias configuradas o activas.
- Variables detectadas por nombre (sin leer ni registrar sus valores): `DB_*`, `JWT_*`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `N8N_API_KEY`, `N8N_ORDER_WEBHOOK_*`, `N8N_DATA_RIGHTS_WEBHOOK_*`, `N8N_EVENTS_WEBHOOK_*`, `FRONTEND_ORIGIN`, `PORT`. La URL y secreto de eventos están vacíos; no se detectó una instancia local n8n ni variables de Meta/WhatsApp.

## Arquitectura funcional existente

| Dominio | Implementación encontrada | Límite verificado |
|---|---|---|
| Catálogo y carrito | Catálogo React usa productos del JSON local y puede fusionar datos de APIs. El carrito contiene cantidad, opciones y precios de presentación. La API incorpora opciones persistidas de configuración. | El navegador no es fuente autorizada para precios, opciones ni existencias. |
| Pedidos | `POST /api/store/orders` valida contacto, consentimientos y clave idempotente; crea pedido, líneas, auditoría y reserva de stock bajo transacción. | El flujo aún necesita prueba de integración y concurrencia contra la base; no se creó un pedido ficticio para probarlo. |
| Precios | `backend/src/services/orderPricing.js` valida precio/variante del servidor y descuentos deterministas; se persisten opciones seleccionadas. | La exactitud depende de que el catálogo local se mantenga sincronizado con precios y opciones autorizados. |
| Inventario | `inventory_items`, `inventory_movements`; el flujo administrativo existente descuenta stock en cambios de estado y lo devuelve al cancelar. | El checkout nuevo debe coordinarse con `orders.stock_deducted` para no descontar dos veces. |
| Facturación | `invoices.order_id` es único; el documento existente se identifica como comprobante interno y distingue el estado de pago. | El estado logístico no debe crear una factura ni marcar un pago como pagado por sí solo. |
| Seguridad de sesión | Roles existentes: `admin`, `colaborador`, `cliente`, `auditor`; `requireAuth` consulta usuario habilitado en cada solicitud. | No existe un modelo granular de permisos por acción; las rutas actuales usan roles amplios. |
| Logistics parcial | Migración aditiva aplicada localmente para `shipments`, `shipment_events`, `tracking_access`, `delivery_incidents`, `notification_outbox`; cambios de estado con versionado; `/rastrear-pedido` y sección administrativa Entregas. | Falta comprobar transacciones bajo concurrencia, privacidad por rol y actualización/revalidación del cliente. |
| Rastreo público | Token aleatorio de 256 bits; solo se persiste SHA-256; endpoint público no acepta número de pedido/factura como credencial y tiene rate limit. | La entrega del enlace depende de una integración de notificación configurada; una respuesta de WhatsApp no acredita pago ni entrega. |
| Gemini | `backend/src/services/agents.js` usa Gemini desde el servidor; el agente de promociones tiene fallback local. | No hay un modelo de imagen configurado/verificado ni se debe declarar generación visual por IA como disponible. |
| Marketing parcial | Migración aditiva aplicada; API protegida para Brand DNA versionado, campañas borrador, versiones creativas, copy Gemini, aprobación humana, biblioteca persistente, calendario interno y exportación SVG determinista. | La generación visual es composición SVG, no generación de imágenes con Gemini. El calendario no publica externamente; faltan búsqueda/filtros completos, pruebas integradas y Meta/WhatsApp oficial. |
| n8n | Existen workflows de inventario, resumen diario, confirmación de pedido, privacidad y un nuevo receptor del outbox. El worker procesa solo eventos logísticos y de Marketing aprobados; entrega al menos una vez con ID estable, sin PII ni tokens de rastreo. | El receptor es un acuse sin efectos externos y está inactivo. No hay deduplicación persistente para futuros efectos laterales. La instancia y URL/secreto no están configurados; no se enviaron eventos ni correos durante las pruebas. |

## Pruebas iniciales reproducidas

- `npm --prefix backend test`: 18/18 aprobadas durante la auditoría inicial; 29/29 aprobadas tras los cambios de esta fase.
- `npm --prefix frontend test`: 69/69 aprobadas.
- `npm --prefix frontend run build`: completado tras cambios de la fase actual.
- Migraciones locales de Logistics y Marketing ejecutadas; se verificaron las tablas previstas y las columnas `selection_options`, `selection_snapshot` y `request_hash`.
- Smoke tests de solo lectura contra el API local: health 200; endpoints protegidos de Logistics y Marketing devuelven 401 sin sesión.
- La cuenta MySQL configurada carece de privilegio para crear esquemas. Con autorización del usuario se ejecutaron migraciones y pruebas en `drop_zone_integration_test`, una base MySQL 8.4 aislada publicada solo en loopback; se confirmó cero fixtures y se eliminó el contenedor. No se escribió en `drop_zone`.
- `npm run schema:integration` se ejecutó dos veces para comprobar repetibilidad. `npm run test:integration` aprobó el checkout HTTP (reserva e idempotencia concurrentes, token hash), Logistics (roles, privacidad, concurrencia de estado, asignación e incidencias) y Marketing (aprobación, calendario interno y precio vigente). La CLI bloquea la configuración de base comercial.
- Revisión visual en navegador con fixtures aislados de Entregas y Marketing a 320, 390, 768 y 1280 px; no se observó overflow horizontal. No equivale a aceptación de rutas con datos MySQL.
- El SVG creativo utiliza el precio almacenado en el backend, texto escapado y las referencias de imagen del producto; si el precio cambia, se impide exportar o aprobar hasta actualizar la versión.
- El estudio de Marketing admite borradores, historial, aprobación administrativa y descarga SVG; no realiza publicación externa ni guarda binarios generados.

## Secuencia de implementación

1. Cerrar seguridad, concurrencia, idempotencia y auditoría del pedido; mantener estados financieros y logísticos independientes.
2. Completar la gestión administrativa y el rastreo público con datos minimizados y pruebas de autorización.
3. Implementar Brand DNA versionado, planificación de texto controlada, composición de marca protegida y biblioteca persistente.
4. Verificar respaldo/restauración y ampliar cobertura de regresión de integración si se agregan rutas; las pruebas principales de checkout, Logistics y Marketing ya corren contra el esquema aislado.
5. Configurar una instancia n8n y credenciales oficiales Meta/WhatsApp en un entorno autorizado; conservar workflows inactivos hasta entonces. No ejecutar publicaciones, despliegues o envíos externos.

## Límites externos conocidos

- No hay evidencia de credenciales de WhatsApp Business Cloud API, Instagram Graph API ni una instancia n8n activa; las publicaciones/envíos automáticos no deben presentarse como operativos.
- Gemini de texto existente no garantiza generación de imágenes. El modo protegido debe seguir funcionando con composición determinista y recursos autorizados.
- No se ha detectado integración GPS/transportista; no se debe representar ubicación en vivo.
