# Inventario de datos e IA

| Flujo | Datos | Origen | Destino | Control |
| --- | --- | --- | --- | --- |
| Pedido | comprador, lineas, precios historicos, entrega | checkout/backend | MySQL | validacion, minimizacion, permisos y auditoria |
| Rastreo | referencia, estados y eventos publicos | MySQL | cliente con token | hash, expiracion, rate limit y respuesta minimizada |
| Logistica IA | identificadores y resumen operativo | servicios autorizados | Gemini | sin SQL libre, PII redactada y confirmacion humana |
| Marketing IA | marca, productos visibles, promociones vigentes | MySQL/recursos oficiales | Gemini | sin datos de clientes, salida estructurada y revision humana |
| Publicacion | creatividad aprobada y metadatos | biblioteca | proveedor oficial | credenciales backend, idempotencia y auditoria |

Los secretos, contrasenas, tokens, direcciones completas y datos financieros privados no se incorporan a prompts ni logs de IA.

