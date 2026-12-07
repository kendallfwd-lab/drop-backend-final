import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { runAgent } from '../services/agents.js';
import { parseFutureSchedule, protectedBrandProfile, renderCreativeSvg, validateCreativePlan } from '../services/marketingRules.js';

const router=Router();
router.use(requireAuth,requireRoles('admin','colaborador'));
const clean=(value,max)=>String(value??'').trim().slice(0,max);
const readPlan=value=>typeof value==='string'?JSON.parse(value):value;
const normalizePlan=value=>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Object.assign(new Error('El plan creativo no tiene un formato válido.'),{status:400});
 for(const field of ['formatId','templateId','headline','description','buttonText'])if(value[field]!==undefined&&typeof value[field]!=='string')throw Object.assign(new Error(`El campo ${field} debe ser texto.`),{status:400});
 return {formatId:clean(value.formatId,40),templateId:clean(value.templateId,50),headline:clean(value.headline,90),description:clean(value.description,260),buttonText:clean(value.buttonText,40)};
};
async function loadBrand(executor=pool,lock=false){
 const [[row]]=await executor.execute(`SELECT p.id,p.current_version AS version,v.profile FROM brand_profiles p JOIN brand_profile_versions v ON v.brand_profile_id=p.id AND v.version=p.current_version WHERE p.active=1 ORDER BY p.created_at LIMIT 1${lock?' FOR UPDATE':''}`);
 if(!row)throw Object.assign(new Error('No hay un perfil de marca activo.'),{status:503});
 return {id:row.id,version:Number(row.version),profile:readPlan(row.profile)};
}
async function loadBrandVersion(executor,version){
 const [[row]]=await executor.execute('SELECT v.profile FROM brand_profiles p JOIN brand_profile_versions v ON v.brand_profile_id=p.id AND v.version=? WHERE p.active=1 ORDER BY p.created_at LIMIT 1',[version]);
 if(!row)throw Object.assign(new Error('No se encontró la versión de marca de esta creatividad.'),{status:409});
 return readPlan(row.profile);
}
async function loadProduct(executor,id){
 const [[product]]=await executor.execute('SELECT id,name,price_crc AS priceCRC,image,active FROM products WHERE id=?',[id]);
 if(!product||!product.active)throw Object.assign(new Error('El producto seleccionado no está disponible.'),{status:409});
 return {...product,priceCRC:Number(product.priceCRC)};
}
function validatePlan(plan){
 const result=validateCreativePlan(plan);
 if(!result.valid)throw Object.assign(new Error(result.errors.join(' ')),{status:400});
 return plan;
}

router.get('/brand-profile',async(_req,res,next)=>{
 try{res.json(await loadBrand())}catch(error){next(error)}
});

router.put('/brand-profile',async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  const expectedVersion=Number(req.body?.version);
  const tagline=clean(req.body?.profile?.tagline,180);
  const tone=clean(req.body?.profile?.tone,300);
  if(!tagline||!tone)return res.status(400).json({message:'Completá la propuesta de marca y el tono de comunicación.'});
  await connection.beginTransaction();
  const brand=await loadBrand(connection,true);
  if(expectedVersion!==brand.version){await connection.rollback();return res.status(409).json({message:'El perfil de marca cambió. Actualizá antes de guardar.'})}
  const nextVersion=brand.version+1;
  const profile={...protectedBrandProfile(),...brand.profile,tagline,tone};
  await connection.execute('INSERT INTO brand_profile_versions(brand_profile_id,version,profile,created_by) VALUES(?,?,?,?)',[brand.id,nextVersion,JSON.stringify(profile),req.user.sub]);
  await connection.execute('UPDATE brand_profiles SET current_version=? WHERE id=?',[nextVersion,brand.id]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'UPDATE_VERSION\',\'brand_profile\',?,?)',[req.user.sub,brand.id,JSON.stringify({version:nextVersion})]);
  await connection.commit();
  res.json({id:brand.id,version:nextVersion,profile});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

router.get('/campaigns',async(_req,res,next)=>{
 try{const [items]=await pool.execute('SELECT id,name,objective,status,starts_at AS startsAt,ends_at AS endsAt,created_at AS createdAt FROM marketing_campaigns ORDER BY created_at DESC LIMIT 100');res.json({items})}catch(error){next(error)}
});

router.get('/publications',async(_req,res,next)=>{
 try{
  const [items]=await pool.execute('SELECT mp.id,mp.creative_id AS creativeId,mc.name AS creativeName,mp.channel,mp.status,mp.scheduled_at AS scheduledAt,mp.last_error AS lastError,mp.created_at AS createdAt FROM marketing_publications mp JOIN marketing_creatives mc ON mc.id=mp.creative_id ORDER BY mp.scheduled_at DESC,mp.created_at DESC LIMIT 100');
  res.json({items});
 }catch(error){next(error)}
});

router.post('/campaigns',async(req,res,next)=>{
 try{
  const name=clean(req.body?.name,180);
  const objective=clean(req.body?.objective,500)||null;
  if(!name)return res.status(400).json({message:'El nombre de la campaña es obligatorio.'});
  const id=randomUUID();
  await pool.execute('INSERT INTO marketing_campaigns(id,name,objective,created_by) VALUES(?,?,?,?)',[id,name,objective,req.user.sub]);
  await pool.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'CREATE\',\'marketing_campaign\',?,?)',[req.user.sub,id,JSON.stringify({name})]);
  res.status(201).json({id,name,objective,status:'DRAFT'});
 }catch(error){next(error)}
});

router.get('/creatives',async(req,res,next)=>{
 try{
  const status=clean(req.query.status,30);
  const search=clean(req.query.search,100);
  const where=[];const params=[];
  if(status){where.push('c.status=?');params.push(status)}
  if(search){where.push('(c.name LIKE ? OR p.name LIKE ?)');params.push(`%${search}%`,`%${search}%`)}
  const [items]=await pool.execute(`SELECT c.id,c.name,c.status,c.format_id AS formatId,c.template_id AS templateId,c.current_version AS version,p.name AS productName,c.created_at AS createdAt,c.updated_at AS updatedAt FROM marketing_creatives c LEFT JOIN products p ON p.id=c.product_id ${where.length?`WHERE ${where.join(' AND ')}`:''} ORDER BY c.updated_at DESC LIMIT 100`,params);
  res.json({items});
 }catch(error){next(error)}
});

router.post('/creatives/suggest',async(req,res,next)=>{
 try{
  const product=await loadProduct(pool,clean(req.body?.productId,120));
  const brand=await loadBrand();
  const request=clean(req.body?.request,1200);
  if(!request)return res.status(400).json({message:'Describí el objetivo del contenido.'});
  const result=await runAgent({agentId:'campaign-studio',message:`Redacta una propuesta de copy para ${product.name} con precio autorizado ₡${product.priceCRC}. Objetivo: ${request}. Respeta el perfil de marca ${JSON.stringify({tagline:brand.profile.tagline,tone:brand.profile.tone,rules:brand.profile.rules})}. No inventes descuentos, compatibilidad, garantía ni disponibilidad. Devuelve un objeto JSON con content.headline (máximo 90 caracteres), content.description (máximo 260), content.buttonText (máximo 40).`,role:req.user.role,userId:req.user.sub});
  if(result.fallback)throw Object.assign(new Error('La generación de copy requiere GEMINI_API_KEY; no se creó un borrador de respaldo.'),{status:503});
  const answer=JSON.parse(result.answer);
  const content=answer.content||{};
  const suggestion={headline:clean(content.headline,90),description:clean(content.description,260),buttonText:clean(content.buttonText,40)};
  if(!suggestion.headline)throw Object.assign(new Error('Gemini devolvió una propuesta sin título válido.'),{status:502});
  res.json({suggestion,model:result.model});
 }catch(error){if(error instanceof SyntaxError)return res.status(502).json({message:'Gemini devolvió una propuesta en un formato no válido.'});next(error)}
});

router.post('/creatives',async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  const name=clean(req.body?.name,180);
  const productId=clean(req.body?.productId,120);
  const plan=validatePlan(normalizePlan(req.body?.plan));
  if(!name||!productId)return res.status(400).json({message:'El nombre y el producto son obligatorios.'});
  await connection.beginTransaction();
  const product=await loadProduct(connection,productId);
  const brand=await loadBrand(connection);
  let campaignId=req.body?.campaignId?clean(req.body.campaignId,36):null;
  if(campaignId){const [[campaign]]=await connection.execute("SELECT id FROM marketing_campaigns WHERE id=? AND status='DRAFT'",[campaignId]);if(!campaign){await connection.rollback();return res.status(409).json({message:'La campaña no existe o ya no admite borradores.'})}}
  const id=randomUUID();
  const savedPlan={...plan,productSnapshot:{id:product.id,name:product.name,image:product.image||null}};
  await connection.execute('INSERT INTO marketing_creatives(id,campaign_id,product_id,name,format_id,template_id,status,current_version,created_by) VALUES(?,?,?,?,?,?,\'DRAFT\',1,?)',[id,campaignId,product.id,name,plan.formatId,plan.templateId,req.user.sub]);
  await connection.execute('INSERT INTO marketing_creative_versions(creative_id,version,plan,product_price_crc,brand_version,model,created_by) VALUES(?,1,?,?,?,NULL,?)',[id,JSON.stringify(savedPlan),product.priceCRC,brand.version,req.user.sub]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'CREATE\',\'marketing_creative\',?,?)',[req.user.sub,id,JSON.stringify({productId,formatId:plan.formatId,templateId:plan.templateId})]);
  await connection.commit();
  res.status(201).json({id,name,status:'DRAFT',version:1,product,plan,brandVersion:brand.version});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

router.put('/creatives/:id',async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  const expectedVersion=Number(req.body?.version);
  const plan=validatePlan(normalizePlan(req.body?.plan));
  const name=clean(req.body?.name,180);
  if(!name)return res.status(400).json({message:'El nombre de la creatividad es obligatorio.'});
  await connection.beginTransaction();
  const [[creative]]=await connection.execute('SELECT id,status,current_version AS version,product_id AS productId FROM marketing_creatives WHERE id=? FOR UPDATE',[req.params.id]);
  if(!creative){await connection.rollback();return res.status(404).json({message:'No se encontró la creatividad.'})}
  if(!['DRAFT','READY_FOR_REVIEW'].includes(creative.status)){await connection.rollback();return res.status(409).json({message:'Solo se pueden editar borradores o propuestas en revisión.'})}
  if(expectedVersion!==Number(creative.version)){await connection.rollback();return res.status(409).json({message:'La creatividad cambió. Actualizá antes de guardar.'})}
  const product=await loadProduct(connection,creative.productId);
  const brand=await loadBrand(connection);
  const version=Number(creative.version)+1;
  const savedPlan={...plan,productSnapshot:{id:product.id,name:product.name,image:product.image||null}};
  await connection.execute('INSERT INTO marketing_creative_versions(creative_id,version,plan,product_price_crc,brand_version,created_by) VALUES(?,?,?,?,?,?)',[creative.id,version,JSON.stringify(savedPlan),product.priceCRC,brand.version,req.user.sub]);
  await connection.execute('UPDATE marketing_creatives SET name=?,format_id=?,template_id=?,current_version=?,status=\'DRAFT\' WHERE id=?',[name,plan.formatId,plan.templateId,version,creative.id]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'CREATE_VERSION\',\'marketing_creative\',?,?)',[req.user.sub,creative.id,JSON.stringify({version})]);
  await connection.commit();
  res.json({id:creative.id,name,version,status:'DRAFT'});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

router.post('/creatives/:id/submit',async(req,res,next)=>{
 try{
  const [result]=await pool.execute("UPDATE marketing_creatives c JOIN products p ON p.id=c.product_id JOIN marketing_creative_versions v ON v.creative_id=c.id AND v.version=c.current_version SET c.status='READY_FOR_REVIEW' WHERE c.id=? AND c.status='DRAFT' AND p.price_crc=v.product_price_crc",[req.params.id]);
  if(!result.affectedRows)return res.status(409).json({message:'El borrador no está disponible para revisión o el precio del producto cambió; actualizalo antes de enviar.'});
  await pool.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'SUBMIT_REVIEW\',\'marketing_creative\',?,JSON_OBJECT(\'status\',\'READY_FOR_REVIEW\'))',[req.user.sub,req.params.id]);
  res.json({id:req.params.id,status:'READY_FOR_REVIEW'});
 }catch(error){next(error)}
});

router.post('/creatives/:id/approve',requireRoles('admin'),async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [[creative]]=await connection.execute('SELECT c.id,c.product_id AS productId,c.status,c.current_version AS version,v.product_price_crc AS savedPrice,p.price_crc AS currentPrice FROM marketing_creatives c JOIN products p ON p.id=c.product_id JOIN marketing_creative_versions v ON v.creative_id=c.id AND v.version=c.current_version WHERE c.id=? FOR UPDATE',[req.params.id]);
  if(!creative){await connection.rollback();return res.status(404).json({message:'No se encontró la creatividad.'})}
  if(creative.status!=='READY_FOR_REVIEW'){await connection.rollback();return res.status(409).json({message:'Solo una creatividad en revisión puede aprobarse.'})}
  if(Number(creative.savedPrice)!==Number(creative.currentPrice)){await connection.rollback();return res.status(409).json({message:'El precio del producto cambió. Actualizá y volvé a enviar la creatividad.'})}
  await connection.execute("UPDATE marketing_creatives SET status='APPROVED' WHERE id=?",[creative.id]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'APPROVE\',\'marketing_creative\',?,JSON_OBJECT(\'status\',\'APPROVED\'))',[req.user.sub,req.params.id]);
  await connection.execute('INSERT INTO notification_outbox(id,event_type,aggregate_id,payload,status) VALUES(?,?,?,?,\'PENDING\')',[randomUUID(),'marketing.creative_approved',creative.id,JSON.stringify({creativeId:creative.id,version:Number(creative.version)})]);
  await connection.commit();
  res.json({id:req.params.id,status:'APPROVED'});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

router.post('/creatives/:id/schedule',requireRoles('admin'),async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  const channel=clean(req.body?.channel,40);
  const scheduledAt=parseFutureSchedule(req.body?.scheduledAt);
  if(!['instagram','whatsapp_status'].includes(channel))return res.status(400).json({message:'El canal seleccionado no está habilitado.'});
  await connection.beginTransaction();
  const [[creative]]=await connection.execute('SELECT c.id,c.name,c.status,c.product_id AS productId,v.product_price_crc AS savedPrice,p.price_crc AS currentPrice FROM marketing_creatives c JOIN products p ON p.id=c.product_id JOIN marketing_creative_versions v ON v.creative_id=c.id AND v.version=c.current_version WHERE c.id=? FOR UPDATE',[req.params.id]);
  if(!creative){await connection.rollback();return res.status(404).json({message:'No se encontró la creatividad.'})}
  if(creative.status!=='APPROVED'){await connection.rollback();return res.status(409).json({message:'Solo se pueden programar creatividades aprobadas.'})}
  if(Number(creative.savedPrice)!==Number(creative.currentPrice)){await connection.rollback();return res.status(409).json({message:'El precio del producto cambió. Actualizá y volvé a aprobar la creatividad.'})}
  const id=randomUUID();
  const scheduleSqlTime=scheduledAt.toISOString().slice(0,19).replace('T',' ');
  await connection.execute("INSERT INTO marketing_publications(id,creative_id,channel,status,scheduled_at,approved_by) VALUES(?,?,?,'SCHEDULED',?,?)",[id,creative.id,channel,scheduleSqlTime,req.user.sub]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'SCHEDULE\',\'marketing_publication\',?,?)',[req.user.sub,id,JSON.stringify({creativeId:creative.id,channel,scheduledAt:scheduledAt.toISOString(),internalScheduleOnly:true})]);
  await connection.execute('INSERT INTO notification_outbox(id,event_type,aggregate_id,payload,status) VALUES(?,?,?,?,\'PENDING\')',[randomUUID(),'marketing.publication_scheduled',id,JSON.stringify({publicationId:id,creativeId:creative.id,channel,scheduledAt:scheduledAt.toISOString()})]);
  await connection.commit();
  res.status(201).json({id,creativeId:creative.id,channel,status:'SCHEDULED',scheduledAt:scheduledAt.toISOString(),externalPublication:false});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

router.patch('/publications/:id/cancel',async(req,res,next)=>{
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [[publication]]=await connection.execute('SELECT id,status FROM marketing_publications WHERE id=? FOR UPDATE',[req.params.id]);
  if(!publication){await connection.rollback();return res.status(404).json({message:'No se encontró la programación.'})}
  if(publication.status!=='SCHEDULED'){await connection.rollback();return res.status(409).json({message:'Solo se puede cancelar una programación pendiente.'})}
  await connection.execute("UPDATE marketing_publications SET status='CANCELLED' WHERE id=?",[publication.id]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,\'CANCEL\',\'marketing_publication\',?,JSON_OBJECT(\'externalPublication\',FALSE))',[req.user.sub,publication.id]);
  await connection.execute('INSERT INTO notification_outbox(id,event_type,aggregate_id,payload,status) VALUES(?,?,?,?,\'PENDING\')',[randomUUID(),'marketing.publication_cancelled',publication.id,JSON.stringify({publicationId:publication.id})]);
  await connection.commit();
  res.json({id:publication.id,status:'CANCELLED'});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
});

async function changeCreativeStorageState(req,res,next,target,allowed){
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [[creative]]=await connection.execute('SELECT id,status FROM marketing_creatives WHERE id=? FOR UPDATE',[req.params.id]);
  if(!creative){await connection.rollback();return res.status(404).json({message:'No se encontró la creatividad.'})}
  if(!allowed.includes(creative.status)){await connection.rollback();return res.status(409).json({message:'La creatividad no puede cambiar a ese estado desde su estado actual.'})}
  await connection.execute('UPDATE marketing_creatives SET status=? WHERE id=?',[target,creative.id]);
  await connection.execute('INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)',[req.user.sub,target,'marketing_creative',creative.id,JSON.stringify({previousStatus:creative.status,status:target})]);
  await connection.commit();
  res.json({id:creative.id,status:target});
 }catch(error){await connection.rollback();next(error)}finally{connection.release()}
}
router.post('/creatives/:id/archive',(req,res,next)=>changeCreativeStorageState(req,res,next,'ARCHIVED',['DRAFT','READY_FOR_REVIEW','APPROVED']));
router.post('/creatives/:id/trash',(req,res,next)=>changeCreativeStorageState(req,res,next,'TRASHED',['DRAFT','READY_FOR_REVIEW','APPROVED','ARCHIVED']));
router.post('/creatives/:id/restore',(req,res,next)=>changeCreativeStorageState(req,res,next,'DRAFT',['ARCHIVED','TRASHED']));

router.get('/creatives/:id.svg',async(req,res,next)=>{
 try{
  const [[row]]=await pool.execute('SELECT v.plan,v.product_price_crc AS savedPriceCRC,v.brand_version AS brandVersion,p.price_crc AS priceCRC FROM marketing_creatives c JOIN products p ON p.id=c.product_id JOIN marketing_creative_versions v ON v.creative_id=c.id AND v.version=c.current_version WHERE c.id=?',[req.params.id]);
  if(!row)return res.status(404).json({message:'No se encontró la creatividad.'});
  if(Number(row.savedPriceCRC)!==Number(row.priceCRC))return res.status(409).json({message:'El precio del producto cambió. Actualizá la creatividad antes de exportarla.'});
  const plan=readPlan(row.plan);
  const productSnapshot=plan.productSnapshot||{};
  const brand=await loadBrandVersion(pool,row.brandVersion);
  res.type('image/svg+xml').send(renderCreativeSvg(plan,{...productSnapshot,priceCRC:row.savedPriceCRC},brand));
 }catch(error){next(error)}
});

router.get('/creatives/:id',async(req,res,next)=>{
 try{
  const [[creative]]=await pool.execute('SELECT c.id,c.name,c.status,c.current_version AS version,c.product_id AS productId,c.campaign_id AS campaignId,p.name AS productName,p.price_crc AS currentPriceCRC,p.image,v.plan,v.product_price_crc AS savedPriceCRC,v.brand_version AS brandVersion FROM marketing_creatives c JOIN products p ON p.id=c.product_id JOIN marketing_creative_versions v ON v.creative_id=c.id AND v.version=c.current_version WHERE c.id=?',[req.params.id]);
  if(!creative)return res.status(404).json({message:'No se encontró la creatividad.'});
  res.json({creative:{...creative,plan:readPlan(creative.plan),savedPriceCRC:Number(creative.savedPriceCRC),currentPriceCRC:Number(creative.currentPriceCRC),priceChanged:Number(creative.savedPriceCRC)!==Number(creative.currentPriceCRC)}});
 }catch(error){next(error)}
});

export default router;
