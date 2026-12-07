# Registro de riesgos

| Riesgo | Impacto | Control | Evidencia esperada | Estado |
| --- | --- | --- | --- | --- |
| BOLA en rastreo | fuga de pedidos | token aleatorio hasheado, expiracion, rate limit | pruebas 401/404 y token ajeno | en implementacion |
| Doble pedido | cobro/reserva duplicada | clave de idempotencia y transaccion | prueba de repeticion | parcial existente |
| Carrera de estados | historial inconsistente | version optimista y bloqueo de fila | prueba 409 | en implementacion |
| Prompt injection | accion no autorizada | herramientas permitidas y salida estructurada | pruebas adversarias | pendiente |
| Precio inventado | publicidad enganosa | precio recuperado del backend al validar | prueba de cambio de precio | pendiente |
| Publicacion accidental | impacto comercial | aprobacion humana e integracion desactivada por defecto | prueba sin credenciales | pendiente |
| Fuga de secretos | compromiso externo | variables backend y logs minimizados | revision de repositorio | continuo |

