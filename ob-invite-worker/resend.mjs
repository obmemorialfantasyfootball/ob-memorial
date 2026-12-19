// Server only. Conservative classification: ambiguous responses are never retried automatically.
export function createResendSender({apiKey,from,fetcher=fetch}) {
 if(typeof apiKey!=='string'||!apiKey.trim()||typeof from!=='string'||!from.trim()||/[\r\n]/.test(from))throw Error('Invalid email provider configuration');
 return async (message,{idempotencyKey}={})=>{
  if(!message||![message.to,message.subject,message.text].every(v=>typeof v==='string'&&v.trim())||/[\r\n]/.test(message.to+message.subject)||typeof idempotencyKey!=='string'||!/^(?:confirmation|postseason-invitation)-[a-zA-Z0-9-]{1,100}$/.test(idempotencyKey))throw Error('Invalid email request');
  try {
   const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},body:JSON.stringify({from,to:[message.to],subject:message.subject,text:message.text}),redirect:'error',signal:AbortSignal.timeout(15000)});
   if(r.ok){const j=await r.json();return typeof j?.id==='string'&&j.id.trim()&&j.id.length<=200?{outcome:'accepted',providerId:j.id}:{outcome:'uncertain'};}
   if(r.status===429)return {outcome:'retryable'};
   if([400,401,403,404,422].includes(r.status))return {outcome:'permanent'};
   return {outcome:'uncertain'};
  }catch{return {outcome:'uncertain'};}
 };
}
