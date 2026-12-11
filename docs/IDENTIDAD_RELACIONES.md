# Diagrama de identidad y relaciones — Drop Zone CR

## Diagrama ER

```mermaid
erDiagram
    USERS ||--o{ ACCOUNT_TOKENS : "genera"
    USERS ||--o{ AUDIT_LOGS : "realiza"
    USERS ||--o{ INVENTORY_MOVEMENTS : "registra"
    CUSTOMERS ||--o{ ORDERS : "realiza"
    CUSTOMERS ||--o{ INVOICES : "recibe"
    ORDERS ||--|{ ORDER_ITEMS : "contiene"
    ORDERS ||--o| INVOICES : "genera"
    INVOICES ||--|{ INVOICE_ITEMS : "contiene"
    INVOICES ||--o{ INVOICE_DOCUMENTS : "tiene"
    PRODUCTS ||--o{ ORDER_ITEMS : "incluye"
    PRODUCTS ||--o{ INVENTORY_ITEMS : "tiene"
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : "movimiento"

    USERS {
        bigint id PK
        varchar name
        varchar email UK
        varchar password_hash
        enum role
        boolean enabled
        datetime email_verified_at
        datetime last_login_at
    }

    ACCOUNT_TOKENS {
        bigint id PK
        bigint user_id FK
        enum purpose
        varchar token_hash
        datetime expires_at
        datetime used_at
        datetime revoked_at
    }

    CUSTOMERS {
        bigint id PK
        varchar name
        varchar email
        varchar phone
    }

    ORDERS {
        char id PK
        varchar code UK
        bigint customer_id FK
        enum status
        int total_crc
    }

    INVOICES {
        char id PK
        varchar invoice_number UK
        char order_id FK
        bigint customer_id FK
        enum payment_status
        int total_crc
    }
```

## Flujo de identidad

```text
Cliente
  │
  ├── users.role = cliente
  ├── Inicio de sesión
  ├── Cookie dz_customer_session
  ├── Panel /cuenta
  └── Pedidos y facturas asociados
          │
          ├── customers
          ├── orders
          └── invoices

Recuperación de contraseña
  │
  ├── users
  ├── account_tokens
  ├── Código de recuperación de 6 dígitos
  └── Nueva contraseña
```

## Entidades principales

- `users`: identidad, correo, contraseña, rol y estado de la cuenta.
- `account_tokens`: códigos temporales para verificación y recuperación.
- `customers`: datos comerciales del cliente.
- `orders`: pedidos realizados y su estado.
- `invoices`: comprobantes relacionados con pedidos y pagos.
- `products`: catálogo e inventario asociado.
- `audit_logs`: acciones realizadas por usuarios administrativos.

## Roles disponibles

```text
admin
colaborador
auditor
cliente
```
