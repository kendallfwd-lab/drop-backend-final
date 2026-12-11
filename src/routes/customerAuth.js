import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { pool } from '../db.js';
import { validEmail } from '../services/validation.js';
import { clearCustomerSessionCookie, requireCustomerAuth, setCustomerSessionCookie, signCustomerSession } from '../middleware/auth.js';

const router = Router();
const tokenHash = value => crypto.createHash('sha256').update(value).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('hex');
const publicUser = user => ({ id: user.id, name: user.name, email: user.email, emailVerified: Boolean(user.emailVerifiedAt), role: 'cliente' });

router.post('/register', async (req, res, next) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const phone = String(req.body?.phone || '').trim().slice(0, 40) || null;
  const password = String(req.body?.password || '');
  if (name.length < 2 || name.length > 140 || !validEmail(email) || password.length < 15 || password.length > 64 || req.body?.termsAccepted !== true) return res.status(400).json({ message: 'Completá los datos, aceptá los términos y usá una contraseña de 15 a 64 caracteres.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[existing]] = await connection.execute('SELECT id FROM users WHERE email=? LIMIT 1 FOR UPDATE', [email]);
    if (existing) { await connection.rollback(); return res.status(409).json({ message: 'Ya existe una cuenta con ese correo.' }); }
    const passwordHash = await bcrypt.hash(password, 12);
    const [created] = await connection.execute("INSERT INTO users(name,email,password_hash,role,enabled,marketing_consent) VALUES(?,?,?,'cliente',1,?)", [name, email, passwordHash, req.body?.marketingAccepted === true ? 1 : 0]);
    const userId = created.insertId;
    const token = newToken();
    await connection.execute('INSERT INTO account_tokens(user_id,purpose,token_hash,expires_at) VALUES(?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 24 HOUR))', [userId, 'email_verification', tokenHash(token)]);
    await connection.execute('INSERT INTO customer_memberships(user_id) VALUES(?)', [userId]);
    const referralCode = `DZ${String(userId).padStart(6, '0')}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    await connection.execute('INSERT INTO customer_referrals(user_id,referral_code) VALUES(?,?)', [userId, referralCode]);
    await connection.execute('INSERT INTO customers(name,email,phone) VALUES(?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),phone=VALUES(phone)', [name, email, phone]);
    await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)', [userId, 'CREATE', 'customer_account', String(userId), JSON.stringify({ emailVerified: false })]);
    await connection.commit();
    res.status(201).json({ user: { id: userId, name, email, emailVerified: false, role: 'cliente' }, verificationRequired: true, message: 'Cuenta creada. Verificá tu correo para activar todos los beneficios.' });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const [[user]] = await pool.execute("SELECT id,name,email,password_hash AS passwordHash,role,enabled,email_verified_at AS emailVerifiedAt FROM users WHERE email=? AND role='cliente' LIMIT 1", [email]);
    if (!user || !user.enabled || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: 'Correo o contraseña incorrectos.' });
    setCustomerSessionCookie(res, signCustomerSession(user));
    await pool.execute('UPDATE users SET last_login_at=UTC_TIMESTAMP() WHERE id=?', [user.id]);
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

router.get('/me', requireCustomerAuth, (req, res) => res.json({ user: publicUser(req.customer) }));
router.post('/logout', (req, res) => { clearCustomerSessionCookie(res); res.json({ ok: true }); });

router.post('/verify-email', async (req, res, next) => {
  const token = String(req.body?.token || '');
  if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(400).json({ message: 'El enlace de verificación no es válido.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[row]] = await connection.execute("SELECT t.id,t.user_id AS userId FROM account_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=? AND t.purpose='email_verification' AND t.used_at IS NULL AND t.revoked_at IS NULL AND t.expires_at>UTC_TIMESTAMP() FOR UPDATE", [tokenHash(token)]);
    if (!row) { await connection.rollback(); return res.status(400).json({ message: 'El enlace expiró o ya fue utilizado.' }); }
    await connection.execute('UPDATE users SET email_verified_at=UTC_TIMESTAMP() WHERE id=?', [row.userId]);
    await connection.execute('UPDATE account_tokens SET used_at=UTC_TIMESTAMP() WHERE id=?', [row.id]);
    await connection.commit();
    res.json({ ok: true, message: 'Correo verificado correctamente.' });
  } catch (error) { await connection.rollback(); next(error); } finally { connection.release(); }
});

router.get('/dashboard', requireCustomerAuth, async (req, res, next) => {
  try {
    const [orders] = await pool.execute("SELECT o.id,o.code,o.status,o.total_crc AS totalCRC,o.created_at AS createdAt,i.id AS invoiceId,i.invoice_number AS invoiceNumber,CASE WHEN o.status IN ('Pagado','Preparación','Despachado','Entregado') THEN 'Pagado' ELSE COALESCE(i.payment_status,'Pendiente') END AS paymentStatus,i.status AS invoiceStatus FROM orders o LEFT JOIN invoices i ON i.order_id=o.id WHERE o.customer_id=(SELECT id FROM customers WHERE email=? LIMIT 1) ORDER BY o.created_at DESC LIMIT 100", [req.customer.email]);
    for (const order of orders) { const [items] = await pool.execute('SELECT product_name AS productName,quantity,unit_price_crc AS unitPriceCRC,line_total_crc AS lineTotalCRC FROM order_items WHERE order_id=? ORDER BY id', [order.id]); order.items = items.map(item => ({ ...item, quantity: Number(item.quantity), unitPriceCRC: Number(item.unitPriceCRC), lineTotalCRC: Number(item.lineTotalCRC || Number(item.quantity) * Number(item.unitPriceCRC)) })); }
    const [[membership]] = await pool.execute('SELECT tier,points FROM customer_memberships WHERE user_id=?', [req.customer.id]);
    const [coupons] = await pool.execute("SELECT code,amount_crc AS amountCRC,minimum_purchase_crc AS minimumPurchaseCRC,status,expires_at AS expiresAt FROM customer_coupons WHERE user_id=? AND status IN ('AVAILABLE','RESERVED') ORDER BY expires_at", [req.customer.id]);
    const [notifications] = await pool.execute('SELECT id,type,title,body,read_at AS readAt,created_at AS createdAt FROM customer_notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 50', [req.customer.id]);
    res.json({ user: publicUser(req.customer), membership: membership || { tier: 'DROP_MEMBER', points: 0 }, orders, coupons, notifications });
  } catch (error) { next(error); }
});

export default router;
