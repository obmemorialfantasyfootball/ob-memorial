const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const single=value=>typeof value==='string'&&value.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
export function activeDraft(policy){
 return policy?.enabled===true&&uuid.test(policy.season)&&typeof policy.since==='string'&&
  Number.isFinite(Date.parse(policy.since))&&Date.parse(policy.since)<=Date.now();
}
export async function draftClaim(rpc,policy){
 if(!activeDraft(policy))return null;
 const args={p_season:policy.season,p_since:policy.since};
 if(policy.receipts===true){
  const job=await rpc('ob_claim_draft_receipt',args);
  if(job){
   if(!uuid.test(job.id)||!single(job.email)||!uuid.test(job.receipt)||!Number.isInteger(job.year)){
    if(uuid.test(job.id))await rpc('ob_finish_draft_receipt',{p_id:job.id,p_status:'failed'});
    throw Error('Review invalid receipt');
   }
   return {id:'receipt:'+job.id,attempt:1,to:job.email,subject:'OB Memorial — Postseason rankings received',
    text:'Your '+job.year+' postseason rankings and draft priorities were saved.\n\nConfirmation number: '+job.receipt+'\n\nKeep this receipt. Your final roster will be determined by the draft.'};
  }
 }
 if(policy.invitations!==true)return null;
 const link=new URL(policy.url);
 if(link.protocol!=='https:'||link.username||link.password||link.hash||link.search)throw Error('Invalid invitation destination');
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 const p_hash=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 const invite=await rpc('ob_claim_draft_invite',{...args,p_hash});
 if(!invite)return null;
 if(!uuid.test(invite.delivery_id)||!single(invite.email)||invite.season_id!==policy.season||!(Date.parse(invite.expires_at)>Date.now())){
  if(uuid.test(invite.delivery_id))await rpc('finish_postseason_invitation',{p_delivery:invite.delivery_id,p_status:'failed',p_provider_id:null});
  throw Error('Review invalid invitation');
 }
 link.hash=new URLSearchParams({season:policy.season,token}).toString();
 return {id:'invite:'+invite.delivery_id,attempt:1,to:invite.email,subject:'OB Memorial — Private postseason draft invitation',
  text:'You qualified for the OB Memorial postseason draft. Use this private link to rank players and set your draft priorities.\n\n'+link.href+'\n\nPlease submit before the deadline shown on the form. Keep your link private.'};
}
export async function draftFinish(rpc,policy,id,attempt,outcome){
 const [kind,key,...extra]=id.split(':');
 if(!activeDraft(policy)||extra.length||!uuid.test(key)||attempt!==1||!['accepted','uncertain'].includes(outcome))return false;
 if(kind==='receipt'&&policy.receipts===true)return await rpc('ob_finish_draft_receipt',{p_id:key,p_status:outcome})===true;
 if(kind!=='invite'||policy.invitations!==true)return false;
 await rpc('finish_postseason_invitation',{p_delivery:key,p_status:outcome,p_provider_id:outcome==='accepted'?'mailapp-'+key:null});
 return true;
}
