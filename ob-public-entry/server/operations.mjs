import {createHash,timingSafeEqual} from 'node:crypto';
import {processConfirmationEmails} from './email-worker.mjs';
export function createOperations({rpc,send,secret,enabled=false,now=()=>performance.now()}) {
 if(enabled && (typeof secret!=='string'||secret.length<32))throw Error('Invalid operations secret');
 const hash=s=>createHash('sha256').update(s).digest();
 return async req=>{
  const reply=(status,data)=>Response.json(data,{status});
  if(!enabled)return reply(503,{error:'Disabled'});
  if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
  const auth=req.headers.get('authorization')||'';
  if(auth.length>4096||!timingSafeEqual(hash(auth),hash('Bearer '+secret)))return reply(401,{error:'Unauthorized'});
  const action=new URL(req.url).pathname.split('/').pop();
  try{
   if(action==='process'){
    // Claim only the next message. Slow providers must not strand a whole batch.
    const start=now(),results=[];
    while(results.length<10 && now()-start<45000){
     const batch=await processConfirmationEmails({rpc,send,enabled:true,limit:1});
     if(!batch.results.length)break;
     results.push(...batch.results);
     if(!batch.results[0].recorded)break;
    }
    const recovered=await rpc('retry_confirmation_notifications',{p_limit:100});
    return reply(200,{claimed:results.length,recorded:results.filter(r=>r.recorded).length,recovered});
   }
   if(action==='cleanup'){
    const notifications=await rpc('cleanup_confirmation_notifications',{p_limit:1000});
    const limits=await rpc('cleanup_submission_limits',{p_limit:1000});
    return reply(200,{notifications,limits});
   }
   return reply(404,{error:'Unknown operation'});
  }catch{return reply(503,{error:'Operation incomplete'});}
 };
}
