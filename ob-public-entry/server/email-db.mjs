// Server-only adapter. Never import from the public browser application.
const allowed = new Set(['ob_claim_draft_receipt','ob_finish_draft_receipt','ob_claim_draft_invite','finish_postseason_invitation','ob_claim_gmail_probe','ob_finish_gmail_probe','claim_confirmation_emails','get_confirmation_receipt','record_confirmation_email_outcome','ingest_confirmation_notification','retry_confirmation_notifications','cleanup_confirmation_notifications','cleanup_submission_limits']);
export function createEmailRpc({url,key,fetcher=fetch}) {
 const base=new URL(url);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||!key||typeof key!=='string') throw Error('Invalid server configuration');
 return async (name,args)=>{
  if(!allowed.has(name))throw Error('Unsupported email RPC');
  const r=await fetcher(new URL('/rest/v1/rpc/'+name,base),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Email database request failed: '+r.status);
  if(r.status===204)return null;
  return await r.json();
 };
}
