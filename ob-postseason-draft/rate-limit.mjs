// Server only. Reuses the existing persistent service-only limiter.
export function makeRateLimit({rpc,secret}) {
 if(typeof rpc!=='function'||typeof secret!=='string'||secret.length<32)throw Error('Limiter configuration required');
 return async ({season,hash})=>{
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',key,enc.encode(`postseason:${season}:${hash}`));
  const bucket=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  const result=await rpc('consume_submission_limit',{p_bucket:bucket});
  if(typeof result!=='boolean')throw Error('Limiter unavailable');
  return result;
 };
}
