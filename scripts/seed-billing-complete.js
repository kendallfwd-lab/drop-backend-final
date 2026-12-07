import 'dotenv/config';
import mysql from 'mysql2/promise';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  timezone: 'Z',
});

const addresses = [
  ['San Jose', 'Desamparados', 'San Miguel', 'Barrio El Carmen, casa 8'],
  ['Alajuela', 'Alajuela', 'San Jose', 'Urbanizacion La Guacima, casa 22'],
  ['Puntarenas', 'Esparza', 'San Rafael', '200 m oeste de la plaza, casa azul'],
  ['Heredia', 'Heredia', 'Mercedes', 'Residencial Los Arcos, casa 14'],
  ['Cartago', 'La Union', 'Tres Rios', 'Centro de Tres Rios, casa 31'],
];

try {
  const [invoices] = await db.execute(`
    SELECT id, order_id AS orderId, payment_status AS paymentStatus
    FROM invoices ORDER BY issued_at
  `);

  for (const [index, invoice] of invoices.entries()) {
    const [province, canton, district, address] = addresses[index % addresses.length];
    const phone = `8${String(7000000 + index * 13791).slice(-7)}`;
    const method = invoice.paymentStatus === 'Pagado'
      ? 'SINPE Movil'
      : invoice.paymentStatus === 'Parcial' ? 'Transferencia bancaria' : 'Pendiente';
    await db.execute(`
      UPDATE invoices SET
        customer_phone_snapshot=COALESCE(NULLIF(customer_phone_snapshot,''),?),
        customer_province=COALESCE(NULLIF(customer_province,''),?),
        customer_canton=COALESCE(NULLIF(customer_canton,''),?),
        customer_district=COALESCE(NULLIF(customer_district,''),?),
        customer_address=COALESCE(NULLIF(customer_address,''),?),
        delivery_address=COALESCE(NULLIF(delivery_address,''),?),
        delivery_notes=COALESCE(NULLIF(delivery_notes,''),?),
        payment_method=COALESCE(NULLIF(payment_method,''),?),
        payment_reference=COALESCE(NULLIF(payment_reference,''),?),
        notes=COALESCE(NULLIF(notes,''),?)
      WHERE id=?
    `, [
      phone, province, canton, district, address, `${address}, ${canton}`,
      'Entregar en horario laboral y confirmar por WhatsApp.', method,
      invoice.paymentStatus === 'Pagado' ? `SINPE-${String(index + 1).padStart(3, '0')}` : null,
      'Informacion de prueba para revisar el flujo completo de facturacion.', invoice.id,
    ]);

    const [[lineCount]] = await db.execute(
      'SELECT COUNT(*) AS total FROM invoice_items WHERE invoice_id=?', [invoice.id],
    );
    if (Number(lineCount.total) === 0 && invoice.orderId) {
      const [orderLines] = await db.execute(
        'SELECT product_id AS productId,product_name AS productName,quantity,unit_price_crc AS unitPrice FROM order_items WHERE order_id=?',
        [invoice.orderId],
      );
      for (const line of orderLines) {
        const subtotal = Number(line.unitPrice) * Number(line.quantity);
        const total = subtotal + Math.round(subtotal * 0.13);
        await db.execute(
          'INSERT INTO invoice_items(invoice_id,product_id,product_name,description,quantity,unit_price_crc,tax_rate,line_total_crc) VALUES(?,?,?,?,?,?,13,?)',
          [invoice.id, line.productId, line.productName, 'Articulo de prueba', line.quantity, line.unitPrice, total],
        );
      }
    }
  }
  console.log(`Facturacion completada: ${invoices.length} registros con contacto, entrega, pago y detalle.`);
} finally {
  await db.end();
}
