import 'dotenv/config';
import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const db=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,timezone:'Z'});
const catalog=JSON.parse(await readFile(new URL('../../frontend/db.json',import.meta.url),'utf8'));
const slug=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
try{
  await db.beginTransaction();
  for(const [index,p] of catalog.products.entries()){
    const id=String(p.id||slug(p.name));const sku=`DZ-${slug(p.name).toUpperCase().slice(0,25)}`;
    await db.execute('INSERT INTO products(id,name,category,price_crc,cost_crc,image,description,featured,display_order) VALUES(?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),category=VALUES(category),price_crc=VALUES(price_crc),image=VALUES(image),description=VALUES(description),featured=VALUES(featured),display_order=VALUES(display_order)',[id,p.name,p.category||'Tecnología',Number(p.priceCRC||0),Number(p.costCRC||0),p.image||null,p.shortDescription||'',Boolean(p.featured),Number(p.displayOrder||index)]);
     const selectionOptions = {
       detailImage: p.detailImage || p.image || null,
       heroImage: p.heroImage || null,
       imageAlt: p.imageAlt || p.name,
       referenceFeatures: Array.isArray(p.referenceFeatures) ? p.referenceFeatures : [],
       specSourceUrl: p.specSourceUrl || null,
       specSourceLinks: Array.isArray(p.specSourceLinks) ? p.specSourceLinks : [],
       specSourceBrand: p.specSourceBrand || null,
       specReferenceTitle: p.specReferenceTitle || null,
       specReferenceNotice: p.specReferenceNotice || null,
       availability: p.availability || 'Consultar',
       models: Array.isArray(p.models) ? p.models : [],
       modelLabel: p.modelLabel || 'Modelo',
       variantLabel: p.variantLabel || 'OpciÃ³n',
       variantInquiryLabel: p.variantInquiryLabel || null,
       inquiryProductName: p.inquiryProductName || null,
       configurable: Boolean(p.configurable),
       colorConfigurable: Boolean(p.colorConfigurable),
       colors: Array.isArray(p.colors) ? p.colors : [],
       showVariantPrices: Boolean(p.showVariantPrices),
       configuratorEyebrow: p.configuratorEyebrow || null,
       configuratorTitle: p.configuratorTitle || null,
     };
     await db.execute('UPDATE products SET gallery=?,variants=?,selection_options=?,features=? WHERE id=?',[JSON.stringify(Array.isArray(p.gallery)?p.gallery:[]),JSON.stringify(Array.isArray(p.variants)?p.variants:[]),JSON.stringify(selectionOptions),JSON.stringify(Array.isArray(p.features)?p.features:[]),id]);
     await db.execute('INSERT INTO inventory_items(product_id,sku,quantity,min_stock,counted) VALUES(?,?,0,3,0) ON DUPLICATE KEY UPDATE sku=VALUES(sku)',[id,sku]);
  }
  await db.commit();console.log(`Catálogo sincronizado: ${catalog.products.length} productos. El inventario permanece sin conteo hasta que ingresés existencias.`);
}catch(e){await db.rollback();throw e}finally{await db.end()}

if(process.argv.includes('--demo')){
  const check=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT||3306),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,timezone:'Z'});
  try{
    const [[existing]]=await check.execute('SELECT COUNT(*) AS n FROM orders');const [[demos]]=await check.execute('SELECT COUNT(*) AS n FROM orders WHERE is_demo=1');
    if(Number(demos.n)>0){console.log('Ya existe un conjunto demo; no se duplicó.');await check.end();process.exit(0)}
    if(Number(existing.n)>0)throw new Error('La base ya tiene ventas. No se agregan pedidos de muestra a una base con ventas existentes.');
    const products=catalog.products;const find=(word)=>products.find(p=>p.name.toLowerCase().includes(word))||products[0];
    const highlights=[['María Fernanda Rojas','maria.rojas@gmail.com',29400,'airpods pro 3','Pendiente'],['Andrés Chaves','andres.chaves@outlook.com',20000,'airpods pro 2','Preparación'],['Valeria Jiménez','valejimenez@gmail.com',86000,'airpods max','Pagado'],['Diego Salazar','diego.s@gmail.com',21900,'airpods 3','Entregado'],['Camila Mora','camila.mora@gmail.com',25000,'airpods pro 3','Entregado']];
    const otherToday=[8000,8000,8000,8000,8000,8000,8000,8000,7640,7640,7640,7640,7640];
    const days=[{ago:6,totals:[40000,40000,40000,40000,35000,30000]},{ago:5,totals:[40000,40000,40000,40000,40000,35000]},{ago:4,totals:[45000,45000,42000,42000,38000,38000]},{ago:3,totals:[50000,50000,50000,50000,40000,40000]},{ago:2,totals:[60000,60000,55000,50000,50000,40584]},{ago:1,totals:[43000,42000,42000,42000,42000,41216]}];
    const names=['Sofía Vargas','José Pérez','Ana Vargas','Carlos Rojas','Luis Mora','Paula Chacón','Daniela Arias','Mateo Solano','Gabriela Castro','Sebastián León','Valentina Ruiz','Marco Jiménez','Isabella Soto'];
    const now=new Date();const crNow=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);const today=new Date(`${crNow}T12:00:00-06:00`);
    const asUtc=(dayOffset,minuteOfDay)=>{const d=new Date(today);d.setUTCDate(d.getUTCDate()+dayOffset);const {year:y,month:m,day}=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).reduce((o,p)=>(o[p.type]=p.value,o),{});const hours=Math.floor(minuteOfDay/60),minutes=minuteOfDay%60;return new Date(`${y}-${m}-${day}T${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:00-06:00`)};
    const addOrder=async(code,customer,price,product,status,offset,hour)=>{const id=randomUUID();const [cr]=await check.execute('INSERT INTO customers(name,email) VALUES(?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',[customer.name,customer.email]);const customerId=cr.insertId;const productRow=find(product);await check.execute('INSERT INTO orders(id,code,customer_id,customer_name,customer_email,status,total_crc,stock_deducted,is_demo,created_at) VALUES(?,?,?,?,?,?,?,0,1,?)',[id,code,customerId,customer.name,customer.email,status,price,asUtc(offset,hour)]);await check.execute('INSERT INTO order_items(order_id,product_id,product_name,quantity,unit_price_crc) VALUES(?,?,?,?,?)',[id,productRow.id,productRow.name,1,price]);return id};
    const previousDaily=[210000,220000,230000,240000,250000,230000,227591];for(let i=0;i<previousDaily.length;i++)await addOrder(`DZ-${String(900+i).padStart(4,'0')}`,{name:names[i],email:`demo.previous.${i+1}@dropzone.cr`},previousDaily[i],products[i%products.length].name,'Entregado',-13+i,12*60);
    let historyIndex=0;for(const day of days)for(let j=0;j<day.totals.length;j++){const name=names[(historyIndex+j)%names.length];await addOrder(`DZ-${String(950+historyIndex).padStart(4,'0')}`,{name,email:`demo.history.${historyIndex+1}@dropzone.cr`},day.totals[j],products[historyIndex%products.length].name,'Entregado',-day.ago,(9+j)*60);historyIndex++}
    for(let j=0;j<otherToday.length;j++){const name=names[j%names.length];await addOrder(`DZ-${String(1043-j).padStart(4,'0')}`,{name,email:`demo.today.${j+1}@dropzone.cr`},otherToday[j],products[(j+2)%products.length].name,'Pagado',0,(17-j)*60)}
    for(let j=0;j<highlights.length;j++){const [name,email,amount,product,status]=highlights[j];const times=[10*60+24,9*60+57,9*60+11,8*60+36,8*60];await addOrder(`DZ-${String(1048-j).padStart(4,'0')}`,{name,email},amount,product,status,0,times[j])}
    const index=previousDaily.length+historyIndex+otherToday.length+highlights.length;
    const countedProducts=products.slice(0,Math.min(5,products.length));for(let i=0;i<products.length;i++){const quantity=i<countedProducts.length?1:12;await check.execute('UPDATE inventory_items SET quantity=?,counted=1 WHERE product_id=?',[quantity,products[i].id])}
    await check.execute("UPDATE orders SET is_demo=0 WHERE is_demo=1");
    await check.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('demo_mode','false') ON DUPLICATE KEY UPDATE setting_value='false'");
    await check.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('data_mode','operational') ON DUPLICATE KEY UPDATE setting_value='operational'");
    console.log(`Cargados ${index} pedidos de demostración. El panel los marca como DEMO y no se deben mezclar con pedidos reales.`);
  }finally{await check.end()}
}
