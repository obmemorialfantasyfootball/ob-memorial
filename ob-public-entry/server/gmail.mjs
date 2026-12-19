import {buildReceipt} from './receipt.mjs';
export const account='obmemorialfantasyfootball@gmail.com';
const reply=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export function gmailHandler({verify,rpc,enabled=false}){
 return async req=>{
  const route=new URL(req.url).pathname.split('/').pop();
  if(req.method==='GET' && route==='status')return reply(200,{mode:enabled?'active':'disabled'});
  if(!enabled)return reply(503);
  if(req.method!=='POST')return reply(405);
  const auth=req.headers.get('authorization')||'';
  if(!auth.startsWith('Bearer ')||auth.length>8192)return reply(401);
  try{
   const claims=await verify(auth.slice(7));
   if(claims.email_verified!==true || claims.email!==account)return reply(403);
  }catch{return reply(401)}
  try{
   if(route==='ready')return reply(200,{ready:true});
   if(route==='claim'){
    const [job]=await rpc('claim_confirmation_emails',{p_limit:1});
    if(!job)return reply(200,{});
    const id=job.email_log_id, attempt=job.attempt_count;
    try{
     const r=await rpc('get_confirmation_receipt',{p_email_log:id});
     if(r?.email_log_id!==id)throw Error();
     if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(r.email)){
      await rpc('record_confirmation_email_outcome',{p_id:id,p_attempt:attempt,p_outcome:'permanent',p_provider_id:null});
      return reply(422);
     }
     const message=buildReceipt({name:r.participant_name,email:r.email,week:`${r.season} — Week ${r.week_number}: ${r.week_name}`,confirmation:r.confirmation_id,picks:r.picks.map(p=>({group:p.group_number,name:p.name})),bonus:r.bonus_prediction});
     return reply(200,{id,attempt,...message});
    }catch{
     await rpc('record_confirmation_email_outcome',{p_id:id,p_attempt:attempt,p_outcome:'retryable',p_provider_id:null});
     return reply(503);
    }
   }
   if(route==='finish'){
    const {id,attempt,outcome}=await req.json();
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isInteger(attempt)||attempt<1||attempt>5||!['accepted','uncertain'].includes(outcome))return reply(400);
    // MailApp provides no provider message ID. Store a local correlation reference.
    await rpc('record_confirmation_email_outcome',{p_id:id,p_attempt:attempt,p_outcome:outcome,p_provider_id:outcome==='accepted'?'mailapp-'+id+'-'+attempt:null});
    return reply(200,{recorded:true});
   }
   return reply(404);
  }catch{return reply(503)}
 };
}
