# Chat IA administrativo de Drop Zone

## Experiencia

`src/features/admin/components/AssistantChat.jsx` implementa el apartado IA a pantalla completa. Mantiene hasta 30 conversaciones localmente por usuario autenticado, permite buscar y borrar chats, iniciar uno nuevo, copiar respuestas y enviar con Enter (Shift+Enter agrega una línea). La mascota `LightningMascot.jsx` es un SVG azul animado que lleva un paquete; respeta la preferencia del sistema por movimiento reducido.

## Cómo responde sin Gemini

`POST /api/admin/assistant/query` requiere sesión con rol admin, colaborador o auditor. El backend determina la consulta y lee MySQL directamente; el endpoint no llama a un modelo generativo.

- Inventario: unidades contadas, bajo mínimo, agotados, sin conteo y búsqueda por producto/SKU.
- Ventas: pedidos e ingresos por período, estados y productos más vendidos.
- Pedidos: detalle por código, estado, total, fecha y productos; no muestra datos personales del cliente.
- Productos: nombre, categoría, precio, SKU y estado del conteo.
- Promociones: promociones vigentes y códigos.
- Clientes: solo conteo agregado.
- Comprobantes internos: totales y estado; incluye aviso de que no sustituye factura electrónica.
- Documentos: busca coincidencias en los archivos aprobados de `backend/knowledge/` y muestra el nombre del archivo fuente.

La respuesta incluye las fuentes MySQL/documentales y el indicador `demo` cuando la base usa los datos de ejemplo. La consulta se limita a 1.200 caracteres y la ruta tiene límite de solicitudes.

## Cargar políticas y documentos

Copia los documentos aprobados en `backend/knowledge/` como `.md`, `.txt`, `.json` o `.csv`. La carpeta se consulta en cada pregunta, por lo que no hay que reiniciar la API. Para PDF/DOCX, convierte antes el contenido a texto/Markdown. No guardes credenciales, tarjetas ni datos personales no necesarios. Los archivos aún no incluidos por la empresa deben cargarse allí; el ZIP no inventa políticas oficiales.

## Límites

Este chat es recuperación determinística, no un modelo de propósito general. Responde sobre los dominios implementados y fragmentos documentales que coinciden por términos; si la política no existe o no coincide, declara que no está cargada. Si `GEMINI_API_KEY` está configurada, el selector del chat también permite elegir uno de los agentes Gemini disponibles para el rol; esa opción es secundaria y no se usa para extraer cifras ni políticas.
