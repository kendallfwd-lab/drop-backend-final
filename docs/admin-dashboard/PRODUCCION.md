# Puesta en producción: panel administrativo Drop Zone

## Arquitectura prevista

```mermaid
flowchart LR
  Browser["React/Vite: dominio HTTPS"] -->|"HTTPS + cookie segura"| API["Node/Express: API"]
  API -->|"TLS"| SQL["MySQL administrado"]
  API --> Gemini["Gemini API"]
  API --> FX["ExchangeRate-API"]
  Store["Checkout React"] -->|"POST pedido y consentimiento"| API
  API -->|"Webhook"| N8N["n8n + SMTP"]
```

## Proveedores y variables

Elegí proveedores para frontend, Express, MySQL y n8n (por ejemplo Vercel, Render/Railway y un MySQL administrado). Verificá directamente los límites, precios y regiones vigentes; este paquete no inventa tarifas ni URLs.

| Componente | Alternativa A | Alternativa B | Decisión que falta |
|---|---|---|---|
| Frontend React | Vercel | Cloudflare Pages | Cuenta, dominio y costo vigentes |
| API Express | Render | Railway | Plan, región y costo vigentes |
| Base MySQL | Aiven | Railway MySQL/servicio compatible | Región, respaldos y costo vigentes |
| Workflows n8n | n8n Cloud | n8n self-hosted en VPS | Plan/costo, mantenimiento y disponibilidad |
| IA | Gemini API | Otro proveedor autorizado por el negocio | Límite, costo, retención y contrato |

Los costos, dominio y URLs quedan pendientes de selección y alta de las cuentas. La tabla orienta la elección y no declara un despliegue ya realizado.

Variables del API: `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_SECURE`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `PRIVACY_POLICY_VERSION`, `N8N_API_KEY`, `N8N_ORDER_WEBHOOK_URL`, `N8N_ORDER_WEBHOOK_SECRET`, `N8N_DATA_RIGHTS_WEBHOOK_URL`, `N8N_DATA_RIGHTS_WEBHOOK_SECRET`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. En desarrollo local, `DEMO_LOCAL_PASSWORD` puede definir la clave de `demo@dropzone.local`; no se debe configurar ni usar en producción.

Variable de compilación frontend: `VITE_ADMIN_API_URL` (origen HTTPS del API; no contiene claves).

## Secuencia de despliegue

1. Aprovisionar MySQL con TLS y restringir el acceso al backend.
2. Cargar secretos desde el gestor del proveedor, no en GitHub.
3. Desplegar API; ejecutar `npm --prefix backend run schema` y `npm --prefix backend run seed:catalog`.
4. Crear el administrador y retirar del entorno temporal la contraseña inicial.
5. Importar los JSON de `n8n/workflows`, asignar credenciales SMTP y variables, probar y activar.
6. Conectar `integration/storefrontOrderClient.js` al checkout existente y compilar React con `VITE_ADMIN_API_URL`.
7. Configurar dominio HTTPS y CORS. Probar login, roles, checkout, pedidos, inventario, agentes, API externa y workflows en URL pública, escritorio y celular.
8. Programar copias MySQL cifradas, probar su restauración y documentar monitoreo.

## Respaldos, monitoreo y reversión

Usá respaldos automáticos del proveedor y una copia cifrada independiente; fijá frecuencia y retención según el negocio. Monitoreá `/api/health` y revisá registros del backend y n8n. Ante fallo, volver al despliegue anterior de frontend/API y restaurar la última copia validada si hubo una migración incompatible.

Las URLs públicas, costos, capturas de pruebas y credenciales de revisión deben completarse después de desplegar en cuentas reales. El plan FWD requiere documentar esas evidencias; no se pueden codificar como valores ficticios.
