import { Router } from 'express';
import { pool } from '../db.js';
import { validEmail } from '../services/validation.js';

const router=Router();
const version=process.env.PRIVACY_POLICY_VERSION||'2026-11-draft';

router.get('/policy',(_req,res)=>res.json({version,status:'Borrador para revisión antes de publicar',sections:[
  {title:'Datos tratados',text:'Este sistema puede procesar nombre, correo electrónico, teléfono, pedidos y mensajes que la persona envía para gestionar compras y solicitudes.'},
  {title:'Finalidad',text:'Los datos se utilizan para atender pedidos, soporte, reportes operativos y solicitudes de acceso, rectificación o supresión.'},
  {title:'Proveedores',text:'Las consultas enviadas al asistente de IA se procesan mediante Google Gemini. El módulo de tipo de cambio consulta ExchangeRate-API. Las notificaciones pueden usar el servicio de correo configurado en n8n. No se deben enviar contraseñas, números de tarjeta ni datos sensibles.'},
  {title:'Seguridad y retención',text:'El backend limita el acceso por rol, usa sesiones seguras y registra operaciones administrativas. Los plazos de conservación deben ser definidos por la persona responsable del negocio antes de producción.'},
  {title:'Derechos',text:'Se pueden solicitar acceso, rectificación o supresión mediante el formulario de esta página. El equipo verificará identidad y documentará la resolución.'},
]}));

router.post('/consent',async(req,res,next)=>{try{
  const email=String(req.body.email||'').trim().toLowerCase();const privacy=req.body.privacyAccepted===true;const terms=req.body.termsAccepted===true;
  if(!validEmail(email)||!privacy||!terms)return res.status(400).json({message:'Correo válido y aceptación explícita de privacidad y términos son requeridos.'});
  const conn=await pool.getConnection();try{await conn.beginTransaction();for(const [type,accepted] of [['privacy',privacy],['terms',terms],['marketing',req.body.marketingAccepted===true]])await conn.execute('INSERT INTO data_consents(customer_email,consent_type,policy_version,accepted,source) VALUES(?,?,?,?,?)',[email,type,version,accepted,String(req.body.source||'storefront').slice(0,80)]);await conn.commit()}catch(error){await conn.rollback();throw error}finally{conn.release()}
  res.status(201).json({ok:true,policyVersion:version});
}catch(error){next(error)}});

router.post('/requests',async(req,res,next)=>{try{
  const email=String(req.body.email||'').trim().toLowerCase();const requestType=req.body.requestType;
  if(!validEmail(email)||!['access','rectification','deletion'].includes(requestType))return res.status(400).json({message:'Ingresá un correo válido y el tipo de solicitud.'});
  await pool.execute('INSERT INTO data_rights_requests(customer_email,request_type,details) VALUES(?,?,?)',[email,requestType,String(req.body.details||'').slice(0,1000)||null]);
  res.status(202).json({ok:true,message:'La solicitud quedó registrada. El equipo verificará la identidad antes de procesarla.'});
}catch(error){next(error)}});

export default router;
