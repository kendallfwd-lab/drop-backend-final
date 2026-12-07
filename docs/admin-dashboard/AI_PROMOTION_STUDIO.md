# Drop Zone AI Promotion Studio

## Implementado

- `Promociones > Nueva promoción` abre un estudio responsive de dos paneles.
- La izquierda mantiene la conversación con el agente `campaign-studio` de Gemini.
- La derecha reutiliza las clases visuales del carrusel `PromotionsCarousel` para la vista previa de escritorio, tablet y móvil.
- El administrador selecciona productos activos, autoriza el precio, escoge una imagen del catálogo y selecciona una plantilla.
- Gemini solo genera contenido estructurado; no recibe acceso directo a MySQL, no cambia precios y no publica por sí mismo.
- Los borradores se guardan en MySQL y la publicación requiere `POST /api/admin/promotions/:id/publish` con rol `admin`.

## Rutas

- Pública: `GET /api/promotions/active`
- Admin: `GET/POST/PATCH /api/admin/promotions`
- Admin: `GET /api/admin/promotions/templates`
- Admin: `POST /api/admin/promotions/ai/chat` y `/ai/generate`
- Admin: `POST /api/admin/promotions/ai/validate`
- Admin: `POST /api/admin/promotions/:id/publish|pause|reactivate|archive|duplicate`
- Admin: `POST /api/admin/promotions/reorder`

## Persistencia

Ejecutar después de tener el catálogo cargado:

```powershell
npm --prefix backend run migrate:promotions
npm --prefix backend run seed:promotions
```

La migración agrega el contrato estructurado (`template_key`, `product_ids`, `price_crc`, `status`, `source`, contenido y vigencia) sin eliminar las columnas históricas de descuentos.

## Publicación pública

El carrusel conserva las cuatro promociones maestras originales y antepone las nuevas promociones publicadas. Las filas migradas de MySQL son respaldo y no reemplazan las piezas originales. Las plantillas y sus estilos siguen siendo código autorizado; Gemini solo modifica contenido, imagen, productos y configuración comercial validada.

En un frontend publicado con backend separado, configurar `VITE_ADMIN_API_URL` y `VITE_PUBLIC_API_ENABLED=true`. Si Gemini no está configurado, el estudio conserva el borrador y permite usar la alternativa manual.

## Límites actuales

La carga de archivo local se utiliza como previsualización del navegador. Para persistir una imagen se debe seleccionar una ruta del catálogo (`/images/...`) o implementar un almacenamiento de assets con autenticación. No se simula una subida externa ni se publica automáticamente sin confirmación humana.
