import {randomBytes,createHash} from 'node:crypto';
export async function run({rpc,send,base,enabled=false}) {
 if(!enabled) return 'disabled';
 const url=new URL(base); if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash) throw Error('Invalid draft URL');
 const token=randomBytes(32).toString('hex');
 const job=await rpc('claim_postseason_invitation',{p_hash:createHash('sha256').update(token).digest('hex')});
 if(!job)return 'empty';
 let status='uncertain',id=null;
 try {url.hash=new URLSearchParams({season:job.season_id,token}).toString(); const result=await send({to:job.email,subject:'OB Memorial — Your private postseason draft invitation',text:`Hello ${job.name},\n\nYou qualified for the postseason draft. Open your private link to rank your players and submit your preferences:\n${url.href}\n\nDo not share this link. Submit before the deadline shown on the draft website.\n`,idempotencyKey:job.delivery_id}); if(result?.status==='accepted'&&typeof result.id==='string'&&result.id.trim().length>0&&result.id.trim().length<=200){status='accepted';id=result.id;}else if(result?.status==='failed')status='failed';}catch{}
 await rpc('finish_postseason_invitation',{p_delivery:job.delivery_id,p_status:status,p_provider_id:id}); return status;
}
