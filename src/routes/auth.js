import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool } from '../db.js';
import { clearSessionCookie, requireAuth, setSessionCookie, signSession } from '../middleware/auth.js';
const router=Router();
router.post('/login',async(req,res,next)=>{try{const email=String(req.body.email||'').trim().toLowerCase();const password=String(req.body.password||'');if(!email||!password||password.length>200)return res.status(400).json({message:'Revisá el correo y la contraseña.'});const [rows]=await pool.execute('SELECT id,name,email,password_hash AS passwordHash,role,enabled FROM users WHERE email=? LIMIT 1',[email]);const user=rows[0];if(!user||!user.enabled||!(await bcrypt.compare(password,user.passwordHash)))return res.status(401).json({message:'Correo o contraseña incorrectos.'});await pool.execute('UPDATE users SET last_login_at=UTC_TIMESTAMP() WHERE id=?',[user.id]);await pool.execute('INSERT INTO audit_logs (user_id,action,entity_type,entity_id,details) VALUES (?,\'LOGIN\',\'session\',?,JSON_OBJECT(\'email\',?))',[user.id,String(user.id),email]);setSessionCookie(res,signSession(user));res.json({user:{id:user.id,name:user.name,email:user.email,role:user.role}})}catch(e){next(e)}});
router.get('/me',requireAuth,async(req,res,next)=>{try{const [rows]=await pool.execute('SELECT id,name,email,role FROM users WHERE id=? AND enabled=1',[req.user.sub]);if(!rows[0])return res.status(401).json({message:'La cuenta está desactivada.'});res.json({user:rows[0]})}catch(e){next(e)}});
router.post('/logout',(req,res)=>{clearSessionCookie(res);res.json({ok:true})});
export default router;
