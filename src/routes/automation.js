import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { pool } from '../db.js';

const router=Router();
router.use((req,res,next)=>{
  const expected=String(process.env.N8N_API_KEY||'');const provided=String(req.get('x-dropzone-automation-key')||'');
  if(expected.length<32||Buffer.byteLength(expected)!==Buffer.byteLength(provided)||!timingSafeEqual(Buffer.from(expected),Buffer.from(provided)))return res.status(401).json({message:'Clave de automatización inválida.'});
  next();
});
router.get('/low-stock',async(_req,res,next)=>{try{const [items]=await pool.execute('SELECT p.name,i.sku,i.quantity,i.min_stock AS minStock FROM inventory_items i JOIN products p ON p.id=i.product_id WHERE i.counted=1 AND i.quantity<=i.min_stock ORDER BY i.quantity,p.name');res.json({items,count:items.length})}catch(e){next(e)}});
router.get('/daily-summary',async(_req,res,next)=>{try{const [rows]=await pool.execute("SELECT COUNT(*) AS ordersCount,COALESCE(SUM(CASE WHEN status<>'Cancelado' THEN total_crc ELSE 0 END),0) AS revenue,SUM(status='Pendiente') AS pending FROM orders WHERE DATE(CONVERT_TZ(created_at,'+00:00','-06:00'))=DATE(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','-06:00'))");res.json({date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date()),...rows[0],currency:'CRC'})}catch(e){next(e)}});
export default router;
