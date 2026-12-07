export function validEmail(value){return typeof value==='string'&&value.length<=190&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());}
export function validPassword(value){return typeof value==='string'&&value.length>=12&&value.length<=200;}
export function validRole(value){return ['admin','colaborador','cliente','auditor'].includes(value);}
export function validPositiveInteger(value){return Number.isInteger(Number(value))&&Number(value)>0;}
export function redactPersonalData(value){return String(value).replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[correo omitido]').replace(/(?<!\w)\+?(?:\d[\s().-]*){8,16}(?!\w)/g,'[número omitido]')}
