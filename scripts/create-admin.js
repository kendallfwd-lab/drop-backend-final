import 'dotenv/config';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { validEmail, validPassword } from '../src/services/validation.js';
dotenv.config({path:'.demo.local.env',override:true});
const {ADMIN_NAME='Kendall Salazar',ADMIN_EMAIL}=process.env;
const ADMIN_PASSWORD=process.env.DEMO_LOCAL_PASSWORD||process.env.ADMIN_PASSWORD;
const isLocalDemoPassword=process.env.NODE_ENV!=='production'&&ADMIN_EMAIL?.trim().toLowerCase()==='demo@dropzone.local'&&typeof ADMIN_PASSWORD==='string'&&ADMIN_PASSWORD.length>=8&&ADMIN_PASSWORD.length<=200;
if(!validEmail(ADMIN_EMAIL)||(!validPassword(ADMIN_PASSWORD)&&!isLocalDemoPassword))throw new Error('Definí ADMIN_EMAIL válido y ADMIN_PASSWORD privado (mínimo 12 caracteres; la cuenta demo local admite 8 o más) en backend/.env.');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD});
try{const hash=await bcrypt.hash(ADMIN_PASSWORD,12);await db.execute("INSERT INTO users(name,email,password_hash,role,enabled) VALUES(?,?,?,'admin',1) ON DUPLICATE KEY UPDATE name=VALUES(name),password_hash=VALUES(password_hash),role='admin',enabled=1",[ADMIN_NAME,ADMIN_EMAIL.trim().toLowerCase(),hash]);console.log(`Administrador habilitado: ${ADMIN_EMAIL}`)}finally{await db.end()}
