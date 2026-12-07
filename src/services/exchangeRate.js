import { pool } from '../db.js';

let cached=null;
let cacheUntil=0;

export async function getUsdCrcRate(){
  if(cached&&Date.now()<cacheUntil)return {...cached,cached:true};
  try {
    const [[stored]]=await pool.execute("SELECT rate,provider,provider_updated_at AS updatedAt,fetched_at AS fetchedAt FROM exchange_rate_cache WHERE base_currency='USD' AND quote_currency='CRC'");
    if(stored&&Date.now()-new Date(stored.fetchedAt).getTime()<22*60*60*1000){cached={base:'USD',quote:'CRC',rate:Number(stored.rate),updatedAt:stored.updatedAt,provider:stored.provider};cacheUntil=Date.now()+22*60*60*1000;return {...cached,cached:true}}
  } catch { /* Database connectivity errors are reported by the live fetch/write path. */ }
  const response=await fetch('https://open.er-api.com/v6/latest/USD',{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Object.assign(new Error('El servicio de tipo de cambio no está disponible.'),{status:502});
  const data=await response.json();
  const rate=Number(data?.rates?.CRC);
  if(data.result!=='success'||!Number.isFinite(rate)||rate<=0)throw Object.assign(new Error('La respuesta externa no contiene un tipo de cambio válido.'),{status:502});
  cached={base:'USD',quote:'CRC',rate,updatedAt:data.time_last_update_utc,provider:'ExchangeRate-API'};
  cacheUntil=Date.now()+22*60*60*1000;
  await pool.execute("INSERT INTO exchange_rate_cache(base_currency,quote_currency,rate,provider,provider_updated_at) VALUES('USD','CRC',?,?,?) ON DUPLICATE KEY UPDATE rate=VALUES(rate),provider=VALUES(provider),provider_updated_at=VALUES(provider_updated_at),fetched_at=UTC_TIMESTAMP()",[rate,cached.provider,cached.updatedAt]);
  return {...cached,cached:false};
}
