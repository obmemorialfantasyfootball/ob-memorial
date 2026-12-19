import {buildReceipt} from './receipt.mjs';
// Inject a trusted server-only RPC client and provider. Provider must classify failures explicitly.
export async function processConfirmationEmails({rpc,send,enabled=false,limit=10}) {
 if(!enabled)return {disabled:true,results:[]};
 if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('Invalid batch size');
 const jobs=await rpc('claim_confirmation_emails',{p_limit:limit});
 if(!Array.isArray(jobs))throw Error('Invalid queue response');
 const results=[];
 for(const job of jobs){
 const id=job.email_log_id,attempt=job.attempt_count;
 let outcome='retryable',providerId=null;
 try{
 const r=await rpc('get_confirmation_receipt',{p_email_log:id});
 if(!r||r.email_log_id!==id)throw Error('Receipt unavailable');
 const message=buildReceipt({name:r.participant_name,email:r.email,week:`${r.season} — Week ${r.week_number}: ${r.week_name}`,confirmation:r.confirmation_id,picks:r.picks.map(p=>({group:p.group_number,name:p.name})),bonus:r.bonus_prediction});
 // Once the provider call starts, a timeout may mean it already accepted.
 outcome='uncertain';
 const response=await send(message,{idempotencyKey:`confirmation-${id}`});
 if(response?.outcome==='accepted'&&typeof response.providerId==='string'&&response.providerId.trim()&&response.providerId.trim().length<=200){outcome='accepted';providerId=response.providerId;}
 else if(['retryable','permanent'].includes(response?.outcome))outcome=response.outcome;
 }catch{/* Never assume a thrown error means the provider did not send. */}
 try{await rpc('record_confirmation_email_outcome',{p_id:id,p_attempt:attempt,p_outcome:outcome,p_provider_id:providerId});results.push({id,outcome,recorded:true});}
 catch{results.push({id,outcome,recorded:false});}
 }
 return {disabled:false,results};
}
