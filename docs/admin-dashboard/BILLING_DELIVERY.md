# Facturación y WhatsApp manual-asistido

La migración `npm --prefix backend run migrate:billing` crea snapshots de teléfono por pedido/factura, datos de ubicación y entrega, método/referencia de pago, metadatos de documentos e historial de preparación de entregas.

Para cargar tres facturas ficticias completas (cliente, teléfono, dirección, entrega y pago):

```powershell
npm --prefix backend run migrate:billing-details
npm --prefix backend run seed:billing-demo
```

Rutas administrativas:

- `GET /api/admin/invoices/:id/whatsapp/recipient`: recupera y normaliza el contacto asociado al pedido.
- `POST /api/admin/invoices/:id/whatsapp/prepare`: genera un mensaje y un enlace `wa.me` para revisión y envío manual.
- `GET /api/admin/invoices/:id/whatsapp/history`: muestra los intentos preparados y sus estados.
- `GET /api/admin/invoices/:id/document`: comprobante responsive con datos de cliente, entrega, pago y botón `Enviar por WhatsApp`.
- `GET /api/admin/invoices/:id/image`: imagen SVG responsive; con `?download=1` se descarga para adjuntarla manualmente.

El botón abre `wa.me` con el número guardado en la factura y un mensaje preparado. El flujo no automatiza WhatsApp Web ni marca un mensaje como enviado; la imagen se descarga y se adjunta manualmente. Para envíos automáticos se requiere configurar y aprobar WhatsApp Business Cloud API, sus credenciales, plantillas y webhooks.

Los comprobantes continúan siendo documentos comerciales internos y no sustituyen una factura electrónica oficial.
