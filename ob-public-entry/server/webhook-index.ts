import {createWebhook} from './webhook.mjs';
import {createEmailRpc} from './email-db.mjs';
const env=(name:string)=>Deno.env.get(name)||'';
// Development lock. Deployment alone cannot activate real email traffic.
const enabled=false && env('EMAIL_WEBHOOK_ENABLED')==='true';
const handle=createWebhook({enabled,secret:env('RESEND_WEBHOOK_SECRET'),rpc:enabled?createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')}):undefined});
Deno.serve((req:Request)=>req.method==='GET' && new URL(req.url).pathname.endsWith('/status')
 ? Response.json({enabled},{headers:{'cache-control':'no-store'}})
 : handle(req));
