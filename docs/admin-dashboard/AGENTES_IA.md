# Agentes de IA para Drop Zone

Los ocho agentes usan Gemini desde el backend. `GEMINI_API_KEY` nunca pasa al navegador. Las consultas registran agente, modelo, longitud de entrada y salida; no se guarda el texto original. Evitá enviar información sensible.

| Agente | Uso | Roles | Entrada | Resultado |
|---|---|---|---|---|
| Asistente del negocio | Consultas sobre catálogo y guías operativas | admin, colaborador, auditor | Pregunta | Respuesta con catálogo y reglas internas disponibles |
| Analista de ventas | Tendencias y pedidos | admin, colaborador, auditor | Pregunta sobre métricas | Hechos, límites y acciones sugeridas |
| Asesor de inventario | Priorizar reposición | admin, colaborador | Pregunta sobre stock | Lista de existencias con conteo confirmado |
| Estudio de promociones | Borradores de campañas | admin, colaborador | Objetivo de campaña | Texto sujeto a revisión; no modifica precios |
| Clasificador de consultas | Apoyo a servicio al cliente | admin, colaborador | Consulta pegada por el operador | Categoría, prioridad y posible respuesta |
| Analista financiero | Ingresos y costos disponibles | admin, auditor | Pregunta financiera | Resumen que distingue ingreso de utilidad y señala faltantes |
| Lector de comprobantes | Estructurar texto de comprobante | admin, colaborador | Texto pegado, no adjuntos | JSON de campos, faltantes y aviso de no validar fiscalmente |
| Revisor de privacidad | Revisar un proceso operativo | admin, auditor | Descripción sin datos personales | Observaciones internas de minimización, acceso y retención |

Los agentes sugieren; no ejecutan operaciones comerciales. Las respuestas deben revisarse. Las consultas con contexto de catálogo o pedidos se envían al proveedor Gemini; completá y publicá la política de privacidad antes de habilitarlos a clientes.
