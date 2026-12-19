// Per normalized email, not shared IP: avoids a household/network entry cap.
export function makeRateLimit({url,key,secret,fetcher=fetch}) {
 return async ({p_email})=>{
  if(typeof secret!=='string'||secret.length<32||!key||!url||new URL(url).protocol!=='https:')throw Error('Rate limiter unavailable');
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',k,enc.encode('entry-email:'+p_email.trim().toLowerCase()));
  const bucket=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  const r=await fetcher(`${url}/rest/v1/rpc/consume_submission_limit`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({p_bucket:bucket})});
  if(!r.ok)throw Error('Rate limiter unavailable');
  const result=await r.json();if(typeof result!=='boolean')throw Error('Invalid rate limiter response');return result;
 };
}
