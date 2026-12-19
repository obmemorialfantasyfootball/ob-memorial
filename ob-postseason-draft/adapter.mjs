import {gateway} from './gateway.mjs';
import {makeRateLimit} from './rate-limit.mjs';
const origin='https://obmemorialfantasyfootball.github.io';
const allowed=new Set(['consume_submission_limit','get_private_postseason_form','submit_postseason_ranked_preferences']);
export function fromEnvironment(env,fetcher=fetch){
 const base=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY'),secret=env('OB_DRAFT_RATE_SECRET');
 const enabled=env('OB_DRAFT_ACTIVATED')==='true'&&base==='https://tzjxlyllodwhuypzmmfa.supabase.co'&&
   !!key&&typeof secret==='string'&&secret.length>=32;
 async function rpc(name,args){
   if(!enabled||!allowed.has(name))throw Error('Unavailable');
   const response=await fetcher(base+'/rest/v1/rpc/'+name,{
     method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
     body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(6000),cache:'no-store'
   });
   if(!response.ok)throw Error('Unavailable');
   return response.json();
 }
 return gateway({origin,rpc,enabled,rateLimit:enabled?makeRateLimit({rpc,secret}):null});
}
