import { createHmac } from 'node:crypto';

const DISCOUNTS=[{id:'audio',amount:5000,match:lines=>lines.reduce((n,x)=>n+(x.product.category==='Audio'?x.quantity:0),0)>=2},{id:'airpods-cases',amount:1500,match:lines=>lines.reduce((n,x)=>n+(x.product.id==='estuches-airpods'?x.quantity:0),0)>=2},{id:'iphone-cases',amount:2000,match:lines=>lines.reduce((n,x)=>n+(x.product.id==='estuches-iphone'?x.quantity:0),0)>=2},{id:'apple-pencil',amount:3000,match:lines=>lines.reduce((n,x)=>n+(x.product.id==='apple-pencil'?x.quantity:0),0)>=2}];
export function parseVariants(value){try{return Array.isArray(value)?value:JSON.parse(value||'[]')}catch{return[]}}
export function parseSelectionOptions(value){try{return value&&typeof value==='object'?value:JSON.parse(value||'{}')}catch{return{}}}
export function hasValidOrderConsents(request){return request?.privacyAccepted===true&&request?.termsAccepted===true&&typeof request?.marketingAccepted==='boolean'}
export function validateOrderOptions(product,options=[]){
 const config=parseSelectionOptions(product.selectionOptions??product.selection_options);
 const variants=parseVariants(product.variants).filter(variant=>variant&&variant.visible!==false);
 for(const option of options){
  const separator=String(option).indexOf(':');
  if(separator<1)throw Object.assign(new Error('Una de las opciones seleccionadas no es válida.'),{status:400});
  const label=String(option).slice(0,separator).trim().toLocaleLowerCase('es-CR');
  const value=String(option).slice(separator+1).trim();
  if(!value)throw Object.assign(new Error('Una de las opciones seleccionadas no es válida.'),{status:400});
  const modelLabels=['modelo',String(config.modelLabel||'').trim().toLocaleLowerCase('es-CR')].filter(Boolean);
  const variantLabels=['color','opción','opcion','variante',String(config.variantLabel||'').trim().toLocaleLowerCase('es-CR')].filter(Boolean);
  if(modelLabels.includes(label)){
   if(!Array.isArray(config.models)||!config.models.includes(value))throw Object.assign(new Error('El modelo seleccionado ya no está disponible.'),{status:409});
   continue;
  }
  if(variantLabels.includes(label)){
   const allowedColors=(Array.isArray(config.colors)?config.colors:[]).map(color=>typeof color==='string'?color:color?.name).filter(Boolean);
   const allowedVariants=[...(Array.isArray(config.variants)?config.variants:[]),...variants.map(variant=>String(variant.name||''))].filter(Boolean);
   if(!allowedColors.includes(value)&&!allowedVariants.includes(value))throw Object.assign(new Error('La variante seleccionada ya no está disponible.'),{status:409});
   continue;
  }
  throw Object.assign(new Error('El tipo de opción seleccionado no está autorizado.'),{status:400});
 }
}
export function authorizedUnitPrice(product,options=[]){
 validateOrderOptions(product,options);
 const variants=parseVariants(product.variants).filter(variant=>variant&&variant.visible!==false);
 const optionValues=options.map(option=>String(option).slice(String(option).indexOf(':')+1).trim());
 const selected=variants.find(variant=>optionValues.includes(String(variant.name)));
 return Number(selected?.priceCRC??product.priceCRC);
}
export function calculateOrderPricing(lines){const subtotal=lines.reduce((sum,line)=>sum+authorizedUnitPrice(line.product,line.options)*line.quantity,0);const discounts=DISCOUNTS.filter(rule=>rule.match(lines)).map(({id,amount})=>({id,amount}));return{subtotal,discounts,total:Math.max(0,subtotal-discounts.reduce((sum,x)=>sum+x.amount,0))}}

export function orderRequestHash(request,secret){
 if(typeof secret!=='string'||secret.length<32)throw new TypeError('Order hash secret must contain at least 32 characters.');
 const canonical={
  customerName:String(request.customerName||'').trim(),
  customerEmail:String(request.customerEmail||'').trim().toLowerCase(),
  phone:String(request.phone||'').trim(),
  privacyAccepted:Boolean(request.privacyAccepted),
  termsAccepted:Boolean(request.termsAccepted),
  marketingAccepted:Boolean(request.marketingAccepted),
  deliveryMethod:String(request.deliveryMethod||'coordination_pending').trim(),
  deliveryAddress:String(request.deliveryAddress||'').trim(),
  province:String(request.province||'').trim(),
  canton:String(request.canton||'').trim(),
  district:String(request.district||'').trim(),
  items:(Array.isArray(request.items)?request.items:[]).map(item=>({
   productId:String(item.productId||''),
   quantity:Number(item.quantity),
   options:Array.isArray(item.options)?item.options.map(String):[],
  })),
 };
 return createHmac('sha256',secret).update(JSON.stringify(canonical)).digest('hex');
}

export function aggregateOrderQuantities(lines){
 const totals=new Map();
 for(const line of lines)totals.set(line.product.id,(totals.get(line.product.id)||0)+line.quantity);
 return totals;
}
