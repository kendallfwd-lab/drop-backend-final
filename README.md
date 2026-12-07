# Backend Drop Zone CR

API Express y servicios MySQL del proyecto. Las variables privadas se configuran en `.env` a partir de `.env.example`.

```powershell
npm ci
npm run dev
```

Las migraciones y seeds se ejecutan desde `backend/`. Los workflows de n8n están en `n8n/workflows/` y no incluyen credenciales.

## Eventos operativos y n8n

El outbox despacha únicamente cambios logísticos y de Marketing aprobados/programados. Para habilitarlo en un entorno autorizado, configura `N8N_EVENTS_WEBHOOK_URL` (HTTPS, salvo loopback en desarrollo) y `N8N_EVENTS_WEBHOOK_SECRET` (mínimo 32 caracteres). Si ambas variables están vacías, el worker no se inicia; una configuración parcial detiene el arranque en vez de fallar en silencio. El worker entrega al menos una vez, con `eventId` estable en el cuerpo y encabezados de idempotencia, reintentos acotados y sin tokens de rastreo ni datos personales de clientes. Cualquier acción futura en n8n debe deduplicar por `eventId` antes de producir efectos.

`n8n/workflows/05-outbox-events.json` valida el secreto y los tipos de evento y devuelve un acuse HTTP 202. Está exportado e inactivo; es un receptor sin acciones externas, no publica en redes ni envía comunicaciones. Como no existe una instancia n8n configurada aquí, no se ha verificado su ejecución ni una deduplicación persistente; la instancia y las credenciales oficiales de Meta/WhatsApp deben configurarse y probarse antes de habilitar efectos externos. La confirmación de pedido existente sigue usando su webhook opcional independiente.

## Pruebas de integración aisladas

Las pruebas de base de datos solo aceptan MySQL en loopback, un puerto distinto de 3306 y un esquema cuyo nombre termina en `_integration_test`. Crea previamente el esquema desechable y otorga a la cuenta de pruebas permisos solo sobre ese esquema. Configura las variables en una terminal; no apuntes al esquema comercial ni compartas credenciales.

```powershell
$env:DB_HOST = "127.0.0.1"
$env:DB_PORT = "3307"
$env:DB_NAME = "drop_zone_integration_test"
$env:DB_USER = "dz_integration"
$env:DB_PASSWORD = "<contraseña local de pruebas>"
npm run schema:integration
npm run test:integration
```

`schema:integration` usa el esquema base del proyecto y las migraciones de Logistics/Marketing sin borrar tablas. Las pruebas inician la API local, usan fixtures sintéticos, comprueban roles, concurrencia, transacciones, outbox y el ciclo de aprobación/calendario de Marketing, y limpian sus registros al terminar. No llaman a Gemini, n8n, Meta ni WhatsApp.
