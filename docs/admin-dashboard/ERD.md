# Modelo entidad-relación

```mermaid
erDiagram
  USERS ||--o{ ORDERS : registra
  USERS ||--o{ AUDIT_LOGS : genera
  USERS ||--o{ AI_AGENT_LOGS : consulta
  PRODUCTS ||--|| INVENTORY_ITEMS : tiene
  PRODUCTS ||--o{ ORDER_ITEMS : vende
  CUSTOMERS ||--o{ ORDERS : realiza
  ORDERS ||--|{ ORDER_ITEMS : contiene
  ORDERS ||--o| INVOICES : documenta
  ORDERS ||--o| ORDER_IDEMPOTENCY : deduplica
  CUSTOMERS ||--o{ DATA_CONSENTS : acepta
```

El esquema completo, tipos, llaves foráneas e índices están en `backend/database/schema.sql` y `DICCIONARIO_DATOS.md`. El detalle de pedido conserva nombre y precio histórico del producto.
