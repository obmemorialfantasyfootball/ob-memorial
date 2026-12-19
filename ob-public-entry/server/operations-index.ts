import {createOperations} from './operations.mjs';
import {createEmailRpc} from './email-db.mjs';
import {createResendSender} from './resend.mjs';
const env=(name:string)=>Deno.env.get(name)||'';
// Development lock. Deployment alone cannot activate real email traffic.
const enabled=false && env('EMAIL_OPERATIONS_ENABLED')==='true';
const handle=createOperations({enabled,secret:env('EMAIL_OPERATIONS_SECRET'),rpc:enabled?createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')}):undefined,send:enabled?createResendSender({apiKey:env('RESEND_API_KEY'),from:env('EMAIL_FROM')}):undefined});
Deno.serve((req:Request)=>req.method==='GET' && new URL(req.url).pathname.endsWith('/status')
 ? Response.json({enabled},{headers:{'cache-control':'no-store'}})
 : handle(req));
