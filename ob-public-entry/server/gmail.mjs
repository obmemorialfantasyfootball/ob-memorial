import {activeDraft,draftClaim,draftFinish} from './draft-mail.mjs';
import {buildReceipt} from './receipt.mjs';
export const account='obmemorialfantasyfootball@gmail.com';
const reply=(status,body={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export function gmailHandler({verify,rpc,probe=false,enabled=false,draft={},weekly=true}){
 return async req=>{
  const route=new URL(req.url).pathname.split('/').pop();
  if(req.method==='GET' && route==='status')return reply(200,{mode:probe?'owner-check':enabled?'active':'disabled'});
  if(!enabled&&!probe)return reply(503);
  if(req.method!=='POST')return reply(405);
  const auth=req.headers.get('authorization')||'';
  if(!auth.startsWith('Bearer ')||auth.length>8192)return reply(401);
  try{
   const claims=await verify(auth.slice(7));
   if(claims.email_verified!==true || claims.email!==account)return reply(403);
  }catch{return reply(401)}
  try{
   if(probe){
    if(route==='claim'){
     const id=await rpc('ob_claim_gmail_probe',{});
     if(!id)return reply(200,{});
     const message=buildReceipt({email:account,name:'OB organizer',week:'Practice only',confirmation:id,bonus:42,
      picks:Array.from({length:14},(_,i)=>({group:i+1,name:'Sample selection '+(i+1)}))});
     return reply(200,{id,attempt:1,...message,subject:'OB Memorial — test confirmation only',text:'TEST ONLY. No contest entry was created.\n\n'+message.text});
    }
    if(route==='finish'){
     const {id,attempt,outcome}=await req.json();
     if(attempt!==1||!['accepted','uncertain'].includes(outcome))return reply(400);
     const recorded=await rpc('ob_finish_gmail_probe',{p_id:id,p_result:outcome});
     return reply(recorded===true?200:409,{recorded});
    }
    return reply(200,{ready:false});
   }
   if(route==='ready')return reply(200,{ready:weekly||activeDraft(draft)});
   if(route==='claim'){
    const pending=await draftClaim(rpc,draft);
    if(pending||!weekly)return reply(200,pending||{});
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
    if(typeof id==='string'&&id.includes(':')){
     const recorded=await draftFinish(rpc,draft,id,attempt,outcome);
     return reply(recorded?200:409,{recorded});
    }
    if(!weekly)return reply(403);
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isInteger(attempt)||attempt<1||attempt>5||!['accepted','uncertain'].includes(outcome))return reply(400);
    // MailApp provides no provider message ID. Store a local correlation reference.
    await rpc('record_confirmation_email_outcome',{p_id:id,p_attempt:attempt,p_outcome:outcome,p_provider_id:outcome==='accepted'?'mailapp-'+id+'-'+attempt:null});
    return reply(200,{recorded:true});
   }
   return reply(404);
  }catch{return reply(503)}
 };
}
