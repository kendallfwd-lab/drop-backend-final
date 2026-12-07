# Fidelidad visual del panel Drop Zone

Las imágenes de `docs/mockups/` son referencias de diseño para la integración en Visual Studio Code/Codex. El panel React real aplica el mismo lenguaje visual: fondo claro, barra lateral fija, acento violeta, tarjetas de métricas, tablas legibles, estados de pedidos/inventario, controles y panel del asistente de IA.

## Pantallas de referencia

| Imagen | Sección | Elementos que debe conservar la interfaz React |
|---|---|---|
| `mockups/01-resumen.png` | Resumen | Cuatro indicadores, ventas semanales, acciones rápidas, alertas y pedidos recientes. |
| `mockups/02-ventas.png` | Ventas | Tabla de pedidos, búsqueda, estado, cliente, monto y seguimiento del pedido. |
| `mockups/03-inventario.png` | Inventario | Existencias, mínimo, estado de conteo, alerta de stock bajo y ajuste con motivo. |
| `mockups/04-productos.png` | Productos | Catálogo, imágenes disponibles, precio CRC, SKU, existencias, visibilidad y acciones. |

## Datos y comportamiento

- Usa los datos que entregue la API/MySQL; no reemplaces las consultas por valores fijos ni por filas inventadas de las imágenes.
- Las cifras de demostración solo se cargan al ejecutar `npm --prefix backend run seed:demo` en una base vacía. El dashboard debe identificarlas con `MODO DEMO · DATOS DE EJEMPLO`.
- Algunas filas, precios, nombres y fechas que aparecen en las imágenes son ilustrativos; conserva la información real del catálogo sincronizado y del backend.
- Si un producto no tiene imagen guardada, presenta el recuadro de producto con icono de respaldo. No fabriques URLs ni imágenes desde el navegador.
- Mantén las acciones conectadas a la API: actualizar pedidos, crear productos/promociones/usuarios, ajustar inventario, exportar CSV, imprimir comprobantes internos y usar los agentes IA.
- La interfaz debe seguir usable en escritorio, tablet y teléfono. Mantén autorización por rol y estados vacíos/carga/error.
- El comprobante es interno; la interfaz no debe presentarlo como factura electrónica oficial de Hacienda.

## Integración en Codex

El ZIP trae `src/features/admin/pages/AdminDashboard.jsx` y sus hojas de estilo, incluida `admin-visual.css`. El instalador y los pasos del README copian este código al repositorio. Si Codex modifica la integración, debe abrir las cuatro imágenes de referencia y comparar el resultado ejecutándose en el navegador; no basta con describir las imágenes o añadir una captura estática.


## Asistente Rayo

La navegación incluye el apartado `IA`, con historial de conversaciones y un chat a pantalla completa. La mascota es un SVG local animado en CSS, con cuerpo en forma de rayo azul, ojos, brazos, manos, piernas y caja de envío. El movimiento respeta `prefers-reduced-motion`. El chat consulta MySQL y documentos locales de forma determinística; no requiere Gemini para recuperar cifras ni políticas.
