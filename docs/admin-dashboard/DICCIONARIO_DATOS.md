# Diccionario de datos (resumen)

| Tabla | Uso | Claves principales |
|---|---|---|
| `users` | Personal y permisos | `id`, `email`, `role`, `enabled`, `password_hash` |
| `products` | Catálogo sincronizado desde la tienda | `id`, `name`, `category`, `price_crc`, `cost_crc`, `active` |
| `inventory_items` | Existencias y mínimo | `product_id`, `sku`, `quantity`, `counted`, `min_stock` |
| `inventory_movements` | Historial de ajustes/pedidos | `id`, `product_id`, `user_id`, `delta`, `reason` |
| `customers` | Contacto de compradores | `id`, `email`, `name`, `phone` |
| `orders` | Pedido, total y estado | `id`, `code`, `customer_id`, `status`, `total_crc`, `is_demo` |
| `order_items` | Productos, precio histórico y cantidad | `id`, `order_id`, `product_id`, `quantity`, `unit_price_crc` |
| `order_sequences` | Consecutivo de pedidos | `year_num`, `last_seq` |
| `order_idempotency` | Evita duplicar pedidos por reenvío | `idempotency_key`, `order_id` |
| `invoice_sequences` | Consecutivo de comprobantes internos | `year_num`, `last_seq` |
| `invoices` | Comprobantes internos, no fiscales | `id`, `invoice_number`, `order_id`, importes CRC |
| `promotions` | Ofertas y vigencias | `id`, `code`, `discount_percent`, `active` |
| `audit_logs` | Acciones administrativas | `user_id`, `action`, `entity_type`, `details` |
| `ai_agent_logs` | Uso de los agentes | `user_id`, `agent_name`, modelo, resúmenes |
| `app_settings` | Estado de demo/configuración | `setting_key`, `setting_value` |
| `data_consents` | Consentimiento por propósito/versión | `customer_email`, `consent_type`, `policy_version`, `accepted` |
| `data_rights_requests` | Solicitudes de acceso, corrección o supresión | correo, tipo, verificación y resolución |
| `exchange_rate_cache` | Caché USD/CRC | monedas, `rate`, proveedor, fecha |

`backend/database/schema.sql` es la fuente completa y autoritativa.
