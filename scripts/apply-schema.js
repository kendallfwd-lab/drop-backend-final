import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const schema=await readFile(new URL('../database/schema.sql',import.meta.url),'utf8');
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,multipleStatements:true});
try{await db.query(schema);console.log('Esquema drop_zone aplicado.')}finally{await db.end()}
