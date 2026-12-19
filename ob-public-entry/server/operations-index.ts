import {createOperations} from './operations.mjs';
import {createEmailRpc} from './email-db.mjs';
import {createResendSender} from './resend.mjs';
const env=(name:string)=>Deno.env.get(name)||'';
const enabled=env('EMAIL_OPERATIONS_ENABLED')==='true';
Deno.serve(createOperations({enabled,secret:env('EMAIL_OPERATIONS_SECRET'),rpc:enabled?createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')}):undefined,send:enabled?createResendSender({apiKey:env('RESEND_API_KEY'),from:env('EMAIL_FROM')}):undefined}));
