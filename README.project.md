# Drop Zone CR

AplicaciÃ³n full-stack para storefront, administraciÃ³n, catÃ¡logo, pedidos, facturaciÃ³n y asistentes de IA.

## Estructura

- `frontend/`: React + Vite, imÃ¡genes, catÃ¡logo, carrito, promociones y dashboard.
- `backend/`: Express, MySQL, autenticaciÃ³n, servicios de IA, migraciones, seeds y pruebas.
- `backend/n8n/workflows/`: automatizaciones exportadas sin credenciales.
- `backend/scripts/stack/`: arranque coordinado y verificaciÃ³n del stack local.
- `backend/docs/project/`: documentaciÃ³n general del proyecto.

## Ejecutar desde un clon limpio

Requisitos: Node.js 20 LTS o superior, npm y MySQL 8.

InstalÃ¡ las dependencias de cada paquete y copiÃ¡ la plantilla privada del backend:

```powershell
npm --prefix frontend ci
npm --prefix backend ci
Copy-Item backend/.env.example backend/.env
```

EditÃ¡ `backend/.env` localmente. Nunca lo subÃ¡s al repositorio. Como mÃ­nimo configurÃ¡ las credenciales de MySQL y un `JWT_SECRET` aleatorio de 32 caracteres o mÃ¡s:

```dotenv
NODE_ENV=development
PORT=4000
FRONTEND_ORIGIN=http://127.0.0.1:5173
COOKIE_SECURE=false
```

PreparÃ¡ el esquema y catÃ¡logo:

```powershell
npm --prefix backend run schema
npm --prefix backend run seed:catalog
```

Para acceder al panel, configurÃ¡ `ADMIN_EMAIL` y `ADMIN_PASSWORD` privados en `backend/.env`, y ejecutÃ¡:

```powershell
npm --prefix backend run create-admin
```

IniciÃ¡ los tres servicios con un Ãºnico comando desde la raÃ­z:

```powershell
npm run dev
```

El stack reserva estrictamente:

- Frontend Vite: `http://127.0.0.1:5173`
- API Express/MySQL: `http://127.0.0.1:4000`
- CatÃ¡logo local: `http://127.0.0.1:3001`

Si un puerto estÃ¡ ocupado, el arranque se detiene antes de crear procesos y muestra cuÃ¡l liberar. No ejecutÃ©s otro `json-server` junto a `npm run dev`.

## Verificar la conexiÃ³n frontend-backend

Con el stack en ejecuciÃ³n, abrÃ­ otra terminal y corrÃ©:

```powershell
npm run verify:stack
```

La verificaciÃ³n comprueba la conexiÃ³n de MySQL mediante `/api/health`, el catÃ¡logo local, el proxy de Vite hacia `/api/catalog/products` y que una ruta administrativa responda `401` sin sesiÃ³n.

## Comandos de calidad

```powershell
npm --prefix frontend run build
npm --prefix frontend run test
npm --prefix backend test
npm run verify:stack
```

El stack coordinado se inicia con `npm --prefix backend run stack:dev` y se verifica con `npm --prefix backend run stack:verify`.

## ProducciÃ³n

Frontend y backend se despliegan como servicios distintos. Durante el build del frontend, configurÃ¡ `VITE_ADMIN_API_URL=https://api.tu-dominio.com`; nunca puede apuntar a `127.0.0.1` en producciÃ³n. En el backend configurÃ¡:

```dotenv
NODE_ENV=production
FRONTEND_ORIGIN=https://tu-dominio.com
COOKIE_SECURE=true
JWT_SECRET=un-secreto-privado-de-32-caracteres-o-mas
```

La plantilla pÃºblica del frontend estÃ¡ en `frontend/.env.example`. Copiala a `frontend/.env.production` (archivo ignorado por Git), reemplazÃ¡ el dominio por la URL HTTPS real y ejecutÃ¡ `npm --prefix frontend run build`. Las claves de MySQL, JWT, Gemini y n8n solo viven en `backend/.env` o en el gestor de secretos del proveedor de despliegue.

La API requiere un entorno Node compatible, MySQL accesible y sus variables privadas. Las claves de Gemini y n8n son opcionales y tambiÃ©n deben permanecer fuera de Git. No se suben `.env`, contraseÃ±as, tokens ni datos reales.

## Datos comerciales

Las imÃ¡genes actuales son ilustraciones de demostraciÃ³n, no fotos verificadas del inventario real. Antes de publicar una oferta, confirmÃ¡ fÃ­sicamente versiÃ³n, color, compatibilidad, disponibilidad, estado, contenido de caja y garantÃ­a.

## Drop Zone Logistics

El checkout registra el pedido antes de abrir WhatsApp, valida precios, variantes, descuentos y existencias en el backend, y entrega un token seguro para **Rastrear pedido**. El administrador dispone del apartado **Entregas** con estados versionados y auditorÃ­a.

En una base existente, creÃ¡ primero un respaldo y luego ejecutÃ¡ `npm --prefix backend run migrate:logistics`. En un clon nuevo, `npm --prefix backend run schema` aplica el esquema y la migraciÃ³n. MySQL conserva solamente el hash del token de seguimiento.

Los comprobantes son internos y no sustituyen facturas electrÃ³nicas fiscales. n8n, WhatsApp Cloud e Instagram permanecen desactivados hasta configurar y verificar credenciales autorizadas.

