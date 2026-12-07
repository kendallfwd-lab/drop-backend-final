export const MARKETING_FORMATS=Object.freeze({INSTAGRAM_STORY:{width:1080,height:1920},WHATSAPP_STATUS:{width:1080,height:1920},INSTAGRAM_PORTRAIT:{width:1080,height:1350},SQUARE_POST:{width:1080,height:1080}});
export const MARKETING_TEMPLATES=Object.freeze(['PREMIUM_DARK','PREMIUM_LIGHT','EXCLUSIVE_OFFER','PRODUCT_LAUNCH','COMBO','CHRISTMAS','MINIMAL','SEASONAL']);
export function parseFutureSchedule(value,now=Date.now()){const date=new Date(value);if(!Number.isFinite(date.getTime())||date.getTime()<=now)throw Object.assign(new Error('Elegí una fecha y hora futura.'),{status:400});return date}
const escapeXml=value=>String(value??'').replace(/[<>&"']/g,char=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[char]));
const safeImage=value=>/^\/images\/[a-zA-Z0-9._/-]+$/.test(String(value||''))?String(value):'';
export function validateCreativePlan(plan={}){const errors=[];if(!MARKETING_FORMATS[plan.formatId])errors.push('Formato no autorizado.');if(!MARKETING_TEMPLATES.includes(plan.templateId))errors.push('Plantilla no autorizada.');if(!String(plan.headline||'').trim())errors.push('El título es obligatorio.');if(String(plan.headline||'').length>90)errors.push('El título supera 90 caracteres.');if(String(plan.description||'').length>260)errors.push('La descripción supera 260 caracteres.');if(String(plan.buttonText||'').length>40)errors.push('El texto del botón supera 40 caracteres.');return{valid:errors.length===0,errors,format:MARKETING_FORMATS[plan.formatId]||null}}
export function renderCreativeSvg(plan,product,brand=protectedBrandProfile()){
 const validation=validateCreativePlan(plan);
 if(!validation.valid)throw Object.assign(new Error(validation.errors.join(' ')),{status:400});
 const {width,height}=validation.format;
 const image=safeImage(product.image);
 const headline=escapeXml(plan.headline);
 const description=escapeXml(plan.description||'');
 const button=escapeXml(plan.buttonText||'Conocé más');
 const productName=escapeXml(product.name);
 const price=new Intl.NumberFormat('es-CR',{maximumFractionDigits:0}).format(Number(product.priceCRC));
 const logo=safeImage(brand.logoPath)||'/images/logo-dropzone.png?v=2';
 const dark=plan.templateId==='PREMIUM_DARK'||plan.templateId==='EXCLUSIVE_OFFER';
 const background=dark?'#10151F':'#FBFCFE';
 const foreground=dark?'#FFFFFF':'#10151F';
 const imageMarkup=image?`<image href="${escapeXml(image)}" x="${width*.12}" y="${height*.2}" width="${width*.76}" height="${height*.4}" preserveAspectRatio="xMidYMid meet"/>`:'';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description"><title id="title">${headline}</title><desc id="description">${description}</desc><rect width="100%" height="100%" fill="${background}"/><image href="${escapeXml(logo)}" x="${width*.08}" y="${height*.055}" width="${width*.22}" height="${height*.06}" preserveAspectRatio="xMinYMid meet"/>${imageMarkup}<text x="${width*.08}" y="${height*.7}" fill="${foreground}" font-family="Inter, sans-serif" font-size="${Math.round(width*.065)}" font-weight="700">${headline}</text><text x="${width*.08}" y="${height*.77}" fill="${foreground}" font-family="Inter, sans-serif" font-size="${Math.round(width*.034)}">${productName} · ₡${price}</text><text x="${width*.08}" y="${height*.82}" fill="${foreground}" font-family="Inter, sans-serif" font-size="${Math.round(width*.028)}">${description}</text><rect x="${width*.08}" y="${height*.88}" width="${width*.54}" height="${height*.06}" rx="${height*.03}" fill="#1662EB"/><text x="${width*.35}" y="${height*.92}" fill="#FFFFFF" text-anchor="middle" dominant-baseline="middle" font-family="Inter, sans-serif" font-size="${Math.round(width*.026)}" font-weight="600">${button}</text></svg>`;
}
export function protectedBrandProfile(){return{name:'DROP_ZONE CR',tagline:'Tecnología que te acompaña.',language:'es-CR',tone:'directo, cordial, tecnológico y minimalista',fontFamily:'Inter',colors:{primary:'#1662EB',deep:'#0D4FD0',ink:'#10151F',background:'#FBFCFE',contact:'#0D9E49'},logoPath:'/images/logo-dropzone.png?v=2',rules:['Usar precios autorizados del backend.','No inventar descuentos, características, garantía o disponibilidad.','No recrear ni deformar el logotipo.','Conservar fotografías reales del catálogo.','Toda publicación requiere aprobación humana.']}}
