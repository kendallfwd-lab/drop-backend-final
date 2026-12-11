import { pool } from '../db.js';
import { redactPersonalData } from './validation.js';
import { AGENTS } from './agentCatalog.js';

export { AGENTS };

export async function analyzeProductImages({ images = [], userId }) {
  if (!process.env.GEMINI_API_KEY) throw Object.assign(new Error('Falta configurar GEMINI_API_KEY en el backend.'), { status: 503 });
  const safeImages = images.filter(item => item && typeof item.dataUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(item.dataUrl)).slice(0, 8);
  if (!safeImages.length) throw Object.assign(new Error('Adjunta al menos una imagen v�lida para analizar.'), { status: 400 });
  const parts = [{ text: 'Analiza cada imagen de producto. Identifica �nicamente el color f�sico visible; no uses el nombre del archivo ni el orden como evidencia. Devuelve SOLO JSON v�lido con {"variants":[{"imageId":"...","colorName":"...","colorHex":"#RRGGBB","confidence":0.0,"requiresReview":false}]} . Si no puedes distinguirlo, usa colorName "Pendiente de revisi�n", colorHex "#CBD5E1", confidence 0 y requiresReview true. Conserva exactamente cada imageId recibido.' }];
  for (const item of safeImages) {
    const [, mime, data] = item.dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i) || [];
    if (data) parts.push({ text: `imageId=${String(item.imageId || '').slice(0, 100)}` }, { inline_data: { mime_type: mime, data } });
  }
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, signal: AbortSignal.timeout(45000),
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 1200 } }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Gemini no pudo analizar las im�genes.'), { status: 502 });
  const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '{}';
  let parsed; try { parsed = JSON.parse(text); } catch { throw Object.assign(new Error('Gemini devolvi� un an�lisis no v�lido.'), { status: 502 }); }
  const variants = Array.isArray(parsed.variants) ? parsed.variants.map(item => ({ imageId: String(item.imageId || ''), colorName: String(item.colorName || 'Pendiente de revisi�n').slice(0, 80), colorHex: /^#[0-9a-f]{6}$/i.test(item.colorHex) ? String(item.colorHex).toUpperCase() : '#CBD5E1', confidence: Math.max(0, Math.min(1, Number(item.confidence) || 0)), requiresReview: Boolean(item.requiresReview) || String(item.colorName || '').toLowerCase() === 'pendiente de revisi�n' })) : [];
  await pool.execute('INSERT INTO ai_agent_logs(user_id,agent_name,input_summary,output_summary,model,success) VALUES(?,?,?,?,?,1)', [userId, 'product-color-analysis', JSON.stringify({ images: safeImages.length }), `Analizadas ${variants.length} variantes.`, model]);
  return { model, variants };
}

const descriptions = {
  'theme-studio':'Sos el diseñador visual de Drop Zone CR. Devuelve SOLO JSON válido con {"message":"...","changes":{}}. changes solo puede incluir templateId (original, christmas, halloween, new-year, valentine, costa-rica, black-friday, summer, futuristic), colorMode (light, dark, system), intensity (0 a 100), decorations (boolean), reducedMotion (boolean) y highContrast (boolean). No generes CSS, HTML, JavaScript, coordenadas, URLs ni propiedades adicionales. Interpreta peticiones en español como "Navidad en oscuro", "más decoración" o "menos imágenes".',
  'product-studio':'Sos el asistente de creacion de productos de Drop Zone CR. Trabaja solo sobre el borrador actual y no busques productos existentes. Devolve solamente JSON valido, sin markdown, con {message,changes,nextQuestion}. changes solo puede incluir name, category, priceCRC, quantity, sku y description. Extrae datos dados por el administrador; no inventes precios, existencias, SKU, compatibilidad ni especificaciones. Podes crear una descripcion comercial solo si el administrador la solicita. Pregunta por un campo faltante a la vez.',
  'billing-assistant':'Ayuda a revisar comprobantes comerciales internos de Drop Zone. Usa solo las facturas, l�neas y totales del contexto autorizado; nunca cambies c�lculos, inventes clientes o afirmes validez fiscal. Se�ala faltantes y recuerda que el documento no sustituye la factura electr�nica oficial.',
  'store-rag':'Responde como asistente operativo de Drop Zone CR. Usa unicamente el contexto recuperado, incluyendo catalogo, inventario y ventas. Si preguntan por el producto mas vendido, usa topSellingProducts y explica el periodo disponible. Si isDemo es true, aclara que son datos de demostracion. Si no hay evidencia, indicalo. No inventes datos ni reveles datos personales.',
  'sales-analyst':'Analiza las m�tricas de ventas de Drop Zone. Separa hechos de hip�tesis, identifica si son datos demo y ofrece hasta tres acciones concretas.',
  'inventory-advisor':'Prioriza reposici�n usando solo productos con conteo confirmado. No recomiendes comprar una cantidad que no puedas justificar con los datos.',
  'campaign-studio':'Crea propuestas breves para el cat�logo Drop Zone. No cambies precios ni promociones activas; marca todo como borrador para revisi�n humana.',
  'support-triage':'Clasifica la consulta por tema y urgencia y propone una respuesta cordial. No afirmes reembolsos ni acciones completadas. No pidas contrase�as ni datos de tarjeta.',
  'finance-review':'Resume cifras contables disponibles. Distingue ingreso de utilidad y di expl�citamente cuando falten costos o datos.',
  'invoice-reader':'Extrae solo campos presentes en el texto entregado. Devuelve JSON v�lido con supplier, date, subtotalCRC, taxCRC, totalCRC, currency y missingFields. No confirmes validez fiscal.',
  'privacy-review':'Revisa la descripci�n contra minimizaci�n, finalidad, acceso y retenci�n. Esto es orientaci�n interna, no dictamen legal. No repitas datos personales.',
};

async function buildContext(agentId,input) {
  if(agentId==='sales-analyst'){
    const [stats]=await pool.execute("SELECT COUNT(*) AS ordersCount,COALESCE(SUM(CASE WHEN status<>'Cancelado' THEN total_crc ELSE 0 END),0) AS revenue,SUM(status='Pendiente') AS pending FROM orders WHERE created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 7 DAY)");
    const [[setting]]=await pool.execute("SELECT setting_value FROM app_settings WHERE setting_key='demo_mode'");
    return {lastSevenDays:stats[0],isDemo:setting?.setting_value==='true'};
  }
  if(agentId==='finance-review'){
    const [rows]=await pool.execute("SELECT COALESCE(SUM(o.total_crc),0) AS revenue,COALESCE(SUM(oi.quantity*p.cost_crc),0) AS knownCost FROM orders o JOIN order_items oi ON oi.order_id=o.id LEFT JOIN products p ON p.id=oi.product_id WHERE o.created_at>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) AND o.status<>'Cancelado'");
    return {last30Days:rows[0],note:'El margen es estimado y depende de que los costos del cat�logo est�n completos.'};
  }
  if(agentId==='inventory-advisor'){
    const [items]=await pool.execute('SELECT p.name,i.sku,i.quantity,i.min_stock AS minStock FROM inventory_items i JOIN products p ON p.id=i.product_id WHERE i.counted=1 AND i.quantity<=i.min_stock ORDER BY i.quantity,p.name LIMIT 30');
    return {lowStock:items,note:'Se excluyen productos sin conteo confirmado.'};
  }
  if(agentId==='store-rag'||agentId==='campaign-studio'){
    const words=[...new Set(String(input).toLowerCase().match(/[a-z0-9������]{3,}/g)||[])].slice(0,5);
    const conditions=words.length?` AND (${words.map(()=>'(LOWER(p.name) LIKE ? OR LOWER(p.category) LIKE ?)').join(' OR ')})`:'';
    const params=words.flatMap(word=>[`%${word}%`,`%${word}%`]);
    const [products]=await pool.execute(`SELECT p.name,p.category,p.price_crc AS priceCRC FROM products p WHERE p.active=1${conditions} ORDER BY p.featured DESC,p.display_order LIMIT 12`,params);
    const [topSellingProducts]=await pool.execute(`SELECT oi.product_name AS name,SUM(oi.quantity) AS units,COUNT(DISTINCT o.id) AS orders FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status<>'Cancelado' GROUP BY oi.product_name ORDER BY units DESC,orders DESC LIMIT 10`);
    const [[salesSummary]]=await pool.execute(`SELECT COUNT(*) AS orders,COALESCE(SUM(CASE WHEN status<>'Cancelado' THEN total_crc ELSE 0 END),0) AS revenue FROM orders`);
    const [[inventorySummary]]=await pool.execute(`SELECT COUNT(*) AS products,SUM(i.counted=1 AND i.quantity<=i.min_stock) AS lowStock,SUM(i.counted=1) AS counted FROM inventory_items i JOIN products p ON p.id=i.product_id WHERE p.active=1`);
    const [[setting]]=await pool.execute("SELECT setting_value FROM app_settings WHERE setting_key='demo_mode'");
    return {products,topSellingProducts,salesSummary,inventorySummary,isDemo:setting?.setting_value==='true',salesPeriod:'Todos los pedidos registrados',knowledge:['Drop Zone CR opera en Costa Rica.','Toda promocion requiere revision humana antes de publicarse.','Los comprobantes de este modulo son internos y no sustituyen factura electronica oficial.']};
  }
  if(agentId==='billing-assistant'){
    const [invoices]=await pool.execute("SELECT invoice_number AS invoiceNumber,customer_name AS customerName,subtotal_crc AS subtotalCRC,tax_crc AS taxCRC,total_crc AS totalCRC,payment_status AS paymentStatus,origin,issued_at AS issuedAt FROM invoices ORDER BY issued_at DESC LIMIT 20");
    return {invoices,request:String(input).slice(0,1000),rules:['Los totales son calculados por el backend y no deben modificarse desde la IA.','El comprobante es interno y no sustituye factura electr�nica oficial.']};
  }
  if(agentId==='privacy-review')return {principles:['finalidad clara','m�nimo de datos','acceso por rol','retenci�n definida','verificaci�n de identidad antes de solicitudes de derechos'],notice:'Pol�tica en borrador; obtener revisi�n responsable antes de publicar.'};
  if(agentId==='invoice-reader')return {expectedFields:['supplier','date','subtotalCRC','taxCRC','totalCRC','currency','missingFields'],note:'No validar autenticidad tributaria ni usar informaci�n financiera sensible.'};
  return {allowedTopics:['estado de pedido','entrega','garant�a','cat�logo','horarios'],note:'No se entrega al agente informaci�n personal de clientes.'};
}

export async function runAgent({ agentId, message, role, userId }) {
  const agent=AGENTS.find(item=>item.id===agentId);
  if(!agent) throw Object.assign(new Error('No se encontr� ese agente.'),{status:404});
  if(!agent.roles.includes(role)) throw Object.assign(new Error('Tu rol no puede usar este agente.'),{status:403});
  const input=String(message||'').trim();
  if(!input||input.length>5000) throw Object.assign(new Error('Ingres� una consulta de hasta 5.000 caracteres.'),{status:400});
  const safeInput=redactPersonalData(input);
  const localProductDraft=()=>JSON.stringify({message:'Gemini no est� disponible. Puedo seguir con un borrador local; complet� los campos del producto y revisalos antes de guardar.',changes:{},nextQuestion:'�Cu�l es el nombre del producto?',fallback:true});
  if(!process.env.GEMINI_API_KEY){
    if(agentId==='product-studio')return {agentId,agentName:agent.name,answer:localProductDraft(),model:'local-fallback',fallback:true};
    if(agentId==='campaign-studio'){
      const answer=JSON.stringify({schemaVersion:'1.0',templateId:'CASES_PREMIUM',internalName:'Borrador de promoci�n Drop Zone',content:{category:'Precio exclusivo',headline:'Promoci�n especial',description:`${safeInput.slice(0,280)}. Revis� el contenido antes de publicarlo.`,secondaryText:'Sujeto a disponibilidad.',priceLabel:'Precio especial',buttonText:'Ver promoci�n',imageAlt:'Promoci�n de Drop Zone'},promotionType:'discount',actionType:'open-product',fallback:true});
      return {agentId,agentName:agent.name,answer,model:'local-fallback',fallback:true};
    }
    if(agentId==='theme-studio'){
      const lower=safeInput.toLocaleLowerCase('es-CR');
      const template=['christmas','halloween','new-year','valentine','costa-rica','black-friday','summer','futuristic'].find(id=>lower.includes(id)) || (lower.includes('navidad')?'christmas':lower.includes('halloween')?'halloween':lower.includes('a�o nuevo')?'new-year':null);
      const colorMode=lower.includes('oscuro')?'dark':lower.includes('sistema')?'system':lower.includes('claro')?'light':null;
      return {agentId,agentName:agent.name,answer:JSON.stringify({message:'Gemini no est� disponible. Prepar� una propuesta local segura para revisi�n.',changes:{...(template?{templateId:template}:{}),...(colorMode?{colorMode}: {})},fallback:true}),model:'local-fallback',fallback:true};
    }
    throw Object.assign(new Error('Falta configurar GEMINI_API_KEY en el backend.'),{status:503});
  }
  const context=await buildContext(agentId,safeInput);
  delete context.isDemo;
  const model=process.env.GEMINI_MODEL||'gemini-flash-lite-latest';
  let answer='';
  try{
  const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},signal:AbortSignal.timeout(30000),
    body:JSON.stringify({system_instruction:{parts:[{text:descriptions[agentId]}]},contents:[{role:'user',parts:[{text:`Contexto autorizado de Drop Zone: ${JSON.stringify(context)}\n\nEntrada del usuario: ${safeInput}`}]}],generationConfig:{temperature:0.25,maxOutputTokens:700}}),
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(result.error?.message||'El proveedor de IA no respondi�.'),{status:502});
  answer=result.candidates?.[0]?.content?.parts?.map(part=>part.text||'').join('')||'No se obtuvo una respuesta.';
  }catch(error){
    const failure=error.status?error:Object.assign(new Error('No fue posible contactar al proveedor de IA. Verific� GEMINI_API_KEY y la conectividad del servidor.'),{status:502});
    if(agentId==='product-studio'){
      answer=localProductDraft();
    }else if(agentId==='campaign-studio'){
      answer=JSON.stringify({schemaVersion:'1.0',templateId:'CASES_PREMIUM',internalName:'Borrador de promoci�n Drop Zone',content:{category:'Precio exclusivo',headline:'Promoci�n especial',description:`${safeInput.slice(0,280)}. Revis� el contenido antes de publicarlo.`,secondaryText:'Sujeto a disponibilidad.',priceLabel:'Precio especial',buttonText:'Ver promoci�n',imageAlt:'Promoci�n de Drop Zone'},promotionType:'discount',actionType:'open-product',fallback:true});
    }else{
      await pool.execute('INSERT INTO ai_agent_logs(user_id,agent_name,input_summary,output_summary,model,success) VALUES(?,?,?,?,?,0)',[userId,agent.id,JSON.stringify({characters:input.length,section:agentId}),String(failure.message||'Fallo de IA').slice(0,300),model]);
      throw failure;
    }
  }
  await pool.execute('INSERT INTO ai_agent_logs(user_id,agent_name,input_summary,output_summary,model,success) VALUES(?,?,?,?,?,1)',[userId,agent.id,JSON.stringify({characters:input.length,section:agentId}),`Respuesta generada (${answer.length} caracteres).`,model]);
  await pool.execute('INSERT INTO audit_logs(user_id,action,entity_type,details) VALUES(?,?,?,?)',[userId,'AI_QUERY',agent.id,JSON.stringify({model})]);
  const fallback=['campaign-studio','product-studio'].includes(agentId)&&answer.includes('"fallback":true');
  return { agentId, agentName:agent.name, answer, model, ...(fallback?{fallback:true}:{}) };
}
