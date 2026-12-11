# Estado de implementación

## Implementado y verificado
- Auditoría de repositorios y contratos existentes.
- Migración incremental `scripts/migrate-customer-ecosystem.js`.
- Registro y login de clientes con rol `cliente` asignado en servidor.
- Cookie de sesión HttpOnly separada de la sesión administrativa.
- Verificación de correo mediante token hash de un solo uso (entrega de correo pendiente de proveedor).
- Endpoint inicial de dashboard de cliente con pedidos, membresía, cupones y notificaciones.
- Acceso frontend `/cuenta/acceso` y portal `/mi-drop-zone`.
- Botón azul `Registrar compra en mi cuenta` debajo de WhatsApp.

## En progreso
- Checkout autenticado conectado al `customer_id` de la sesión.
- Servicio de correo transaccional y recuperación de contraseña.
- Recompensa automática, cupones y sincronización de estados.

## Pendiente
- Membresías avanzadas, referidos, favoritos, campañas y estadísticas de cliente.
- Panel administrativo de fidelización.
- Configuración real de Resend/Gemini/Railway.

## Verificación
- Backend: sintaxis de rutas/migración y `npm test`: 30 pasaron, 1 integración MySQL omitida.
- Frontend: `npm run build` pasó con 2078 módulos.
- No se ejecutó todavía migración contra una base de datos real.

## Cambios locales protegidos
Se conservaron cambios previos del propietario en `frontend/src/features/admin/api/adminApi.js` y en los archivos backend existentes; no se sobrescribieron ni se publicaron.
