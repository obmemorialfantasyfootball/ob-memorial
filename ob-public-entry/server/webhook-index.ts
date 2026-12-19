import {createWebhook} from './webhook.mjs';
import {createEmailRpc} from './email-db.mjs';
const env=(name:string)=>Deno.env.get(name)||'';
const enabled=env('EMAIL_WEBHOOK_ENABLED')==='true';
Deno.serve(createWebhook({enabled,secret:env('RESEND_WEBHOOK_SECRET'),rpc:enabled?createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')}):undefined}));
