import { randomUUID } from 'node:crypto';

export async function ensureInternalOrderInvoice(connection, order) {
  const [[existing]] = await connection.execute('SELECT id,invoice_number AS invoiceNumber FROM invoices WHERE order_id=? LIMIT 1', [order.id]);
  if (existing) return existing;
  const year = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(new Date()));
  await connection.execute('INSERT INTO invoice_sequences(year_num,last_seq) VALUES(?,LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_seq=LAST_INSERT_ID(last_seq+1)', [year]);
  const [[sequence]] = await connection.execute('SELECT LAST_INSERT_ID() AS sequence');
  const invoiceId = randomUUID();
  const invoiceNumber = `DZ-${year}-${String(sequence.sequence).padStart(6, '0')}`;
  const total = Number(order.totalCRC);
  const tax = Math.round(total * 13 / 113);
  const subtotal = total - tax;
  await connection.execute(`INSERT INTO invoices(id,invoice_number,order_id,customer_id,customer_name,customer_email,customer_phone_snapshot,subtotal_crc,tax_crc,total_crc,status,payment_status,origin,currency,notes,verification_code) VALUES(?,?,?,?,?,?,?,?,?,?,'Emitida','Pendiente','pedido','CRC',?,?)`, [invoiceId, invoiceNumber, order.id, order.customerId || null, order.customerName, order.customerEmail || null, order.customerPhoneSnapshot || null, subtotal, tax, total, 'Comprobante interno generado al registrar el pedido.', randomUUID()]);
  const [items] = await connection.execute('SELECT product_id AS productId,product_name AS productName,quantity,unit_price_crc AS unitPriceCRC FROM order_items WHERE order_id=? ORDER BY id', [order.id]);
  for (const item of items) await connection.execute('INSERT INTO invoice_items(invoice_id,product_id,product_name,quantity,unit_price_crc,line_total_crc) VALUES(?,?,?,?,?,?)', [invoiceId, item.productId, item.productName, item.quantity, item.unitPriceCRC, Number(item.quantity) * Number(item.unitPriceCRC)]);
  return { id: invoiceId, invoiceNumber };
}
