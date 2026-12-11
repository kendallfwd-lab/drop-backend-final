# Drop Zone Customer Ecosystem V5.0

## Objetivo
Conectar cuentas de clientes, compras registradas, comprobantes, seguimiento, recompensas y administración sobre la arquitectura Express/MySQL existente.

## Arquitectura encontrada
- Frontend React/Vite independiente.
- Backend Express con MySQL, cookies HttpOnly, roles administrativos y rutas de storefront.
- Pedidos existentes con idempotencia, inventario, tracking y comprobante interno.
- WhatsApp abre `wa.me`; no se automatiza WhatsApp Web.

## Fases
1. Auditoría y contratos.
2. Migración incremental de cuentas y fidelización.
3. Registro, login, verificación y recuperación segura.
4. Checkout autenticado y portal Mi Drop Zone.
5. Estados, comprobantes, correo y recompensas idempotentes.
6. Membresías, referidos, cupones, favoritos, campañas y analítica.
7. Pruebas, seguridad, documentación y preparación de despliegue.

## Criterios de aceptación
- Ninguna ruta pública puede asignar rol administrativo.
- Tokens de seguridad se almacenan solo como hash y son de un solo uso.
- Totales, inventario, estados y cupones se calculan y autorizan en backend.
- Reintentos no duplican pedidos, comprobantes ni recompensas.
- WhatsApp existente permanece disponible.

## Riesgos y dependencias
Correo transaccional, Gemini y despliegue Railway requieren variables y credenciales externas. No se publican secretos ni se ejecutan migraciones destructivas automáticamente.
