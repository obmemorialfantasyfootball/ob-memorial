import {createHandler} from './handler.mjs';
import {makeRateLimit} from './rate-limit.mjs';
const env=(k:string)=>Deno.env.get(k);
const host='obmemorialfantasyfootball.github.io',origin='https://'+host;
const url=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY'),secret=env('TURNSTILE_SECRET_KEY');
const ready=(env('ENTRY_RATE_SECRET')?.trim().length??0)>=32;
// Dedicated practice bucket. It can never consume a participant's quota.
const limit=makeRateLimit({url,key,secret:'ob-practice-only-fixed-bucket-for-synthetic-entries'});
const uuid=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const practice=createHandler({
 origin,enabled:!!secret&&env('TURNSTILE_HOSTNAME')===host&&!!key&&!!url,
 url:'https://practice.invalid',key:'practice-only',
 verifyAbuse:async(_req:Request,x:any)=>{
  if(x.week!==uuid(1)||x.name!=='Practice Player'||x.email!=='practice@example.invalid'||!Object.hasOwn(x.bonus,uuid(2))||
    x.options.some((v:string,i:number)=>![uuid(100+i*2),uuid(101+i*2)].includes(v))||
    typeof x.token!=='string'||!x.token||x.token.length>2048)return false;
  const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),body:new URLSearchParams({secret:secret!,response:x.token})});
  if(!r.ok)return false;
  const v=await r.json();
  return v.success===true&&v.hostname===host&&v.action==='practice_entry';
 },
 rateLimit:()=>limit({p_email:'practice@example.invalid'}),
 // No network submission, database entry or outbound email.
 fetcher:async()=>Response.json(crypto.randomUUID())
});
Deno.serve(req=>{
 if(req.method==='GET'&&req.headers.get('Origin')===origin)
  return Response.json({weeklyRateConfigured:ready},{headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':origin}});
 return practice(req);
});
