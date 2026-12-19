import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.3.1';
import {gmailHandler} from './gmail.mjs';
import {createEmailRpc} from './email-db.mjs';
const env=(key:string)=>Deno.env.get(key)||'';
const audience=env('OB_SCRIPT_CLIENT_ID');
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
async function verify(token:string){
 if(!audience)throw Error('Missing script identity');
 return (await jwtVerify(token,keys,{issuer:['https://accounts.google.com','accounts.google.com'],audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub']})).payload;
}
// Keep disabled until the dedicated script identity and owner test are confirmed.
const enabled=false && !!audience && env('OB_GMAIL_ENABLED')==='true';
Deno.serve(gmailHandler({enabled,verify,rpc:enabled?createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')}):undefined}));
