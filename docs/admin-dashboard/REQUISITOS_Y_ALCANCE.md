# Auditoría de requisitos aplicables al módulo administrativo Drop Zone

Revisado contra el Proyecto Final Full Stack FWD y el Plan de Producción FWD adjuntos. Este paquete cubre el back office y los puntos del proyecto que lo alimentan. No pretende sustituir el anteproyecto académico completo ni afirmar que ya existe un despliegue público.

## Requisitos aplicables y estado del paquete

| Requisito documental | Estado | Implementación / límite |
|---|---|---|
| React, rutas protegidas y vistas por rol | Incluido | Login administrativo, sesión por cookie HttpOnly y roles admin, colaborador y auditor en frontend/backend. |
| Node.js + Express y SQL relacional | Incluido | API Express y esquema MySQL con catálogo, inventario, pedidos, clientes, comprobantes internos, promociones, auditoría, consentimiento y solicitudes de datos. |
| Bcrypt, JWT en `.env`, vencimiento y seguridad de rutas | Incluido | Hash bcrypt; JWT en cookie HttpOnly; expiración; rol y estado revalidados en la base de datos en cada solicitud. |
| Validación de entradas y errores | Parcial | Validación de cuenta, correo, pedido, cantidades, promociones y campos requeridos; limitación para login, checkout, consentimiento y solicitudes. Ampliar pruebas de límites antes de producción. |
| Backend organizado por capas | Parcial | Rutas, middleware, servicios de IA, autorización, tipo de cambio, validación, base de datos y scripts separados. Algunas consultas de operación continúan en el archivo de rutas; extraer controladores/modelos queda como mejora arquitectónica. |
| Al menos 8 agentes IA con propósito y roles | Incluido | Ocho agentes de Gemini con roles permitidos, contexto autorizado y bitácora; requiere `GEMINI_API_KEY`. El lector de comprobantes recibe texto, no correo ni archivos. |
| Chat IA de consulta de tienda, MySQL y políticas | Incluido | Apartado propio con historial local por usuario, mascota SVG animada, consulta determinística de MySQL/documentos sin Gemini y modo opcional con agentes Gemini cuando existe la clave. Políticas oficiales deben cargarse en `backend/knowledge/`. |
| API externa real y credenciales protegidas | Incluido | Tipo de cambio USD/CRC desde backend, caché de 22 h y atribución visible; no necesita token. No se integra el servicio API BCCR en esta versión: el Banco Central anunció una transición de disponibilidad para la API asociada a esos indicadores desde el 4/12/2026. Verificar el estado oficial antes de cambiar proveedor: https://www.bccr.fi.cr/cr/es/noticias/listado-de-noticias/2026/nueva-version-servicio-resumen-mercado-financiero-internacional.html |
| Tres workflows n8n exportados | Incluido y extendido | Alerta de stock, resumen diario y confirmación de pedido; se agrega notificación de solicitudes de datos. Importar en n8n, configurar SMTP/variables y activar. |
| Login, cierre, registro interno y permisos por rol | Parcial | Admin inicial por script y gestión de usuarios en el panel. Sin registro público de clientes ni recuperación automática de contraseña. |
| Gobernanza, privacidad y eliminación | Parcial | Páginas `/privacidad`, `/terminos`, `/eliminar-cuenta`; consentimiento en la API de checkout; solicitud de derechos y anonimización tras verificación explícita. Textos marcados como borrador hasta completar y aprobar. |
| Pruebas unitarias | Incluido en módulo | Pruebas nativas `node:test` para validaciones y permisos: `npm --prefix backend test`. No sustituye pruebas integrales de MySQL, navegador o servicios externos. |
| README, variables, ERD y diccionario | Incluido | Ver README, `.env.example`, `docs/ERD.md`, `docs/DICCIONARIO_DATOS.md` y `docs/AGENTES_IA.md`. |
| Plan público, URLs, capturas y costos finales | Pendiente de configuración | Faltan cuentas, dominio, costos contratados, despliegue, capturas reales y prueba pública. No se deben inventar. |
| Anteproyecto, cronograma, historias, mockups completos y libro de marca | Fuera del ZIP administrativo | Son entregables del proyecto académico completo y no pertenecen al back office. |

## Condiciones para ver pedidos reales

El backend importa el catálogo actual desde `db.json`, pero el checkout existente debe llamar a `integration/storefrontOrderClient.js` y pasar la aceptación explícita de privacidad y términos. Hasta integrar ese helper, pedidos por WhatsApp no se sincronizan automáticamente. Una vez conectado y desplegado el backend/MySQL, el panel calcula ventas y pedidos desde datos persistidos.

Los datos de la imagen están disponibles con `seed:demo` solo en una base vacía. Se marcan como demostración y nunca representan ventas reales.

## Antes de producción

1. Configurar MySQL, aplicar el esquema y crear el administrador inicial. Cargar políticas aprobadas en `backend/knowledge/` como Markdown o texto para que el chat las encuentre.
2. Configurar Gemini, n8n y SMTP si se utilizarán.
3. Configurar dominio HTTPS, CORS, respaldos y monitoreo.
4. Completar y aprobar privacidad/términos y enlazar el consentimiento al checkout.
5. Integrar el checkout existente y desplegar frontend/API.
