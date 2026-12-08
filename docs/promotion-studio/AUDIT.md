# Auditoría inicial del AI Promotion Studio

## Estado verificado

- El frontend es React 19 + Vite y el backend es Express + MySQL.
- El panel ya tenía `PromotionStudio`, publicación de promociones y chat `campaign-studio`.
- El carrusel público ya tenía configuradores visuales para combo de estuches y AirPods.
- La tabla `promotions` almacenaba banner, productos, precio, vigencia y estado, pero no una configuración interactiva persistente.
- La API pública filtra por `active`, `published`, vigencia y productos visibles.

## Decisión de arquitectura

La experiencia interactiva se guarda como JSON versionado en `promotions.interactive_config`. El backend normaliza los tipos de componentes permitidos y limita grupos, modelos, colores y textos. Gemini no genera HTML, CSS ni JavaScript ejecutable.

El frontend público continúa renderizando componentes React autorizados y usa la configuración publicada para grupos, modelos y colores. La API administrativa es la única vía para guardar la configuración.

## Pendiente

- Herramientas de Gemini para editar propiedades de forma incremental.
- Versionado y comparación de borradores/publicaciones.
- Biblioteca persistente de imágenes y asociaciones a variantes.
- Pruebas E2E del flujo autenticado completo.
