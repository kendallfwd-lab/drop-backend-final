import 'dotenv/config';
import mysql from 'mysql2/promise';
import { randomUUID } from 'node:crypto';

const db = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  timezone: 'Z',
});

const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric' }).format(new Date());
const examples = [
  {
    name: 'María Fernanda Rojas', email: 'maria.rojas.factura@example.test', phone: '88881234', province: 'Puntarenas', canton: 'Esparza', district: 'San Rafael', address: '200 m oeste de la plaza, casa azul con portón blanco', delivery: 'Residencial Las Palmas, casa 14, Esparza', notes: 'Entregar después de las 4:00 p. m. Avisar por WhatsApp al llegar.', paymentStatus: 'Pagado', paymentMethod: 'SINPE Móvil', reference: 'SINPE-DEMO-001', paidAt: '2026-12-01 16:20:00', products: [['AirPods Pro 3', 1], ['Adaptador de corriente USB-C de Apple', 1]],
  },
  {
    name: 'Andrés Chaves', email: 'andres.chaves.factura@example.test', phone: '87774567', province: 'San José', canton: 'Desamparados', district: 'San Miguel', address: 'Barrio El Carmen, casa 8, frente al parque', delivery: 'Barrio El Carmen, casa 8, Desamparados', notes: 'Casa con rótulo “Chaves”. Recibe Laura Chaves.', paymentStatus: 'Parcial', paymentMethod: 'Transferencia bancaria', reference: 'TRX-DEMO-002', paidAt: null, products: [['AirPods Pro 2', 1]],
  },
  {
    name: 'Valeria Jiménez', email: 'valeria.jimenez.factura@example.test', phone: '86663421', province: 'Alajuela', canton: 'Alajuela', district: 'San José', address: 'Urbanización La Guácima, casa 22, entrada por calle principal', delivery: 'Urbanización La Guácima, casa 22, Alajuela', notes: 'Entregar en recepción si no hay nadie en casa.', paymentStatus: 'Pendiente', paymentMethod: 'Pendiente', reference: null, paidAt: null, products: [['AirPods Max', 1]],
  },
];

const findProduct = async (name) => {
  const [[product]] = await db.execute('SELECT id,name,price_crc AS priceCRC FROM products WHERE name LIKE ? AND active=1 LIMIT 1', [`%${name}%`]);
  if (!product) throw new Error(`No se encontró el producto de ejemplo: ${name}`);
  return product;
};

try {
  await db.beginTransaction();
  for (const example of examples) {
    const [[existing]] = await db.execute('SELECT id,invoice_number AS invoiceNumber FROM invoices WHERE customer_email=? LIMIT 1', [example.email]);
    if (existing) continue;
    const [customerResult] = await db.execute(
      'INSERT INTO customers(name,email,phone) VALUES(?,?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id),name=VALUES(name),phone=VALUES(phone)',
      [example.name, example.email, example.phone],
    );
    const customerId = customerResult.insertId;
    const lines = [];
    let subtotal = 0;
    for (const [name, quantity] of example.products) {
      const product = await findProduct(name);
      const lineSubtotal = Number(product.priceCRC) * Number(quantity);
      subtotal += lineSubtotal;
      lines.push({ product, quantity, lineSubtotal, tax: Math.round(lineSubtotal * 0.13), total: lineSubtotal + Math.round(lineSubtotal * 0.13) });
    }
    const tax = lines.reduce((sum, line) => sum + line.tax, 0);
    const total = subtotal + tax;
    await db.execute('INSERT INTO invoice_sequences(year_num,last_seq) VALUES(?,LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_seq=LAST_INSERT_ID(last_seq+1)', [Number(year)]);
    const [[sequence]] = await db.execute('SELECT LAST_INSERT_ID() AS sequence');
    const invoiceNumber = `DZ-${year}-${String(sequence.sequence).padStart(5, '0')}`;
    const invoiceId = randomUUID();
    await db.execute(`INSERT INTO invoices(
      id,invoice_number,customer_id,customer_name,customer_email,customer_phone_snapshot,
      customer_province,customer_canton,customer_district,customer_address,delivery_address,delivery_notes,
      subtotal_crc,tax_crc,total_crc,payment_status,payment_method,payment_reference,paid_at,origin,currency,notes,is_demo
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      invoiceId, invoiceNumber, customerId, example.name, example.email, example.phone,
      example.province, example.canton, example.district, example.address, example.delivery, example.notes,
      subtotal, tax, total, example.paymentStatus, example.paymentMethod, example.reference, example.paidAt,
      'manual', 'CRC', 'Datos ficticios para probar el flujo de facturación y entrega.', 1,
    ]);
    for (const line of lines) {
      await db.execute(
        'INSERT INTO invoice_items(invoice_id,product_id,product_name,description,quantity,unit_price_crc,tax_rate,line_total_crc) VALUES(?,?,?,?,?,?,?,?)',
        [invoiceId, line.product.id, line.product.name, 'Artículo de ejemplo', line.quantity, line.product.priceCRC, 13, line.total],
      );
    }
    console.log(`Factura ficticia creada: ${invoiceNumber} · ${example.name}`);
  }
  await db.commit();
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
