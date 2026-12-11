import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { pool } from './db.js';
import authRouter from './routes/auth.js';
import customerAuthRouter from './routes/customerAuth.js';
import adminRouter from './routes/admin.js';
import privacyRouter from './routes/privacy.js';
import storefrontRouter from './routes/storefront.js';
import automationRouter from './routes/automation.js';
import assistantRouter from './routes/assistant.js';
import promotionsRouter from './routes/promotions.js';
import catalogRouter from './routes/catalog.js';
import logisticsRouter from './routes/logistics.js';
import marketingRouter from './routes/marketing.js';
import { startNotificationOutboxWorker } from './services/notificationOutbox.js';

if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32)throw new Error('JWT_SECRET debe contener al menos 32 caracteres. Copiá backend/.env.example a backend/.env y configurala.');
const app=express();
app.disable('x-powered-by');
app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
// Keep local Vite ports available while allowing deployments to provide their own list.
const allowedOrigins=[
  ...String(process.env.FRONTEND_ORIGIN||'').split(','),
  'http://127.0.0.1:5173','http://localhost:5173',
  'http://127.0.0.1:5180','http://localhost:5180'
].map(x=>x.trim()).filter(Boolean);
const isAllowedOrigin=origin=>{
  if(!origin||allowedOrigins.includes(origin))return true;
  if(process.env.NODE_ENV==='production')return false;
  try{
    const url=new URL(origin);
    return url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  }catch{return false}
};
app.use(cors({origin(origin,cb){if(isAllowedOrigin(origin))return cb(null,true);return cb(Object.assign(new Error('Origen no autorizado.'),{status:403}))},credentials:true}));
// Product galleries are uploaded separately, but allow a bounded multipart-style
// JSON payload so an older client cannot fail with "request entity too large".
app.use(express.json({limit:'50mb'}));app.use(cookieParser());
app.use((req,res,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.headers.origin&&!isAllowedOrigin(req.headers.origin))return res.status(403).json({message:'Origen no autorizado.'});next()});
app.get('/api/health',async(_req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true,service:'drop-zone-admin-api'})}catch{res.status(503).json({ok:false})}});
app.use('/api/auth/login',rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:true,legacyHeaders:false,message:{message:'Demasiados intentos. Esperá unos minutos e intentá de nuevo.'}}));
app.use('/api/admin/agents',rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false}));
app.use('/api/admin/assistant',rateLimit({windowMs:60*1000,limit:40,standardHeaders:true,legacyHeaders:false}));
app.use('/api/privacy/requests',rateLimit({windowMs:60*60*1000,limit:5,standardHeaders:true,legacyHeaders:false}));
app.use('/api/privacy/consent',rateLimit({windowMs:60*60*1000,limit:20,standardHeaders:true,legacyHeaders:false}));
app.use('/api/store/orders',rateLimit({windowMs:60*60*1000,limit:20,standardHeaders:true,legacyHeaders:false}));
app.use('/api/store/tracking',rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,message:{message:'Demasiadas consultas. Esperá unos minutos e intentá de nuevo.'}}));
app.use('/api/auth',authRouter);app.use('/api/customer',customerAuthRouter);app.use('/api/admin/assistant',assistantRouter);app.use('/api/admin',adminRouter);
app.use('/api/admin/marketing',marketingRouter);
app.use('/api/privacy',privacyRouter);
app.use('/api/store',storefrontRouter);
app.use('/api/admin/logistics',logisticsRouter);
app.use('/api/promotions',promotionsRouter);
app.use('/api/catalog',catalogRouter);
app.use('/api/automation',automationRouter);
app.use((req,res)=>res.status(404).json({message:'No se encontró este recurso.'}));
app.use((error,_req,res,_next)=>{if(res.headersSent)return;const status=Number(error.status||error.statusCode)||(error.code==='ER_DUP_ENTRY'?409:500);if(status>=500)console.error(error);const message=error.type==='entity.too.large'?'La imagen o promoción supera el límite permitido de 50 MB.':status===409?'Ya existe un registro con esos datos.':status>=500?'Ocurrió un error en el servidor.':error.message;res.status(status).json({message})});
const port=Number(process.env.PORT||4000);
const hasOutboxWebhookConfig=Boolean(process.env.N8N_EVENTS_WEBHOOK_URL||process.env.N8N_EVENTS_WEBHOOK_SECRET);
const stopOutboxWorker=hasOutboxWebhookConfig?startNotificationOutboxWorker({pool,webhookUrl:process.env.N8N_EVENTS_WEBHOOK_URL,secret:process.env.N8N_EVENTS_WEBHOOK_SECRET}):()=>{};
const server=app.listen(port,()=>console.log(`Drop Zone Admin API disponible en http://127.0.0.1:${port}`));
let shuttingDown=false;
const shutdown=async()=>{if(shuttingDown)return;shuttingDown=true;stopOutboxWorker();await new Promise(resolve=>server.close(resolve));await pool.end();process.exit(0)};
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
