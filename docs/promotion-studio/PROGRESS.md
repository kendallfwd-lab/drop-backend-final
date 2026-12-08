# Progreso del Promotion Studio

## Completado

- Migración no destructiva de `interactive_config`.
- API pública y administrativa con configuración interactiva.
- Seed idempotente para las cuatro promociones maestras.
- Editor administrativo para grupos, productos, modelos, colores y componentes autorizados.
- Carrusel público conectado con modelos y colores configurados.
- Almacenamiento persistente de imágenes en `promotion_assets`, con límite de 2 MB y acceso público solo para promociones publicadas.
- Historial en `promotion_versions`, restauración segura como nueva versión y auditoría de cambios.
- Herramientas incrementales de Gemini con operaciones limitadas, propuesta visible y aplicación explícita del administrador.
- Pruebas backend: 29 aprobadas y 1 omitida por dependencia MySQL. Frontend: 69 aprobadas. Build de producción aprobado.

## Pendientes de infraestructura

- Validar compatibilidad de variantes en backend.
- Configurar un proveedor de objetos (S3, Cloudinary o Railway Volume) si el volumen de imágenes deja de ser adecuado para MySQL.
- Si se requiere publicación atómica de contenido y configuración, agregar una transacción y flujo de aprobación editorial único.
