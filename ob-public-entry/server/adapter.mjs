import {makeRateLimit} from './rate-limit.mjs';
import {createHandler} from './handler.mjs';
// Server-only environment. Fail closed until explicitly enabled.
export function fromEnvironment(env,fetcher=fetch){
 const secret=env('TURNSTILE_SECRET_KEY'), hostname=env('TURNSTILE_HOSTNAME');
 const rateSecret=env('ENTRY_RATE_SECRET');
 return createHandler({rateLimit:makeRateLimit({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY'),secret:rateSecret,fetcher}),url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY'),origin:env('ENTRY_ORIGIN'),enabled:env('ENTRY_ENABLED')==='true'&&!!secret&&!!hostname&&typeof rateSecret==='string'&&rateSecret.length>=32,fetcher,verifyAbuse:async(_req,x)=>{
 if(typeof x.token!=='string'||!x.token||x.token.length>2048)return false;
 const r=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),body:new URLSearchParams({secret,response:x.token})});
 if(!r.ok)return false;const v=await r.json();return v.success===true&&v.hostname===hostname&&v.action==='entry';
 }});
}
