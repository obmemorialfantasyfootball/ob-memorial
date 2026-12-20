import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.3.1';
import {gmailHandler} from './gmail.mjs';
import {createEmailRpc} from './email-db.mjs';
const env=(key:string)=>Deno.env.get(key)||'';
const audience='1089578285373-hnqhl0bekkpphmk886mi19mo2dmm47fk.apps.googleusercontent.com';
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
async function verify(token:string){
 if(!audience)throw Error('Missing script identity');
 return (await jwtVerify(token,keys,{issuer:['https://accounts.google.com','accounts.google.com'],audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub']})).payload;
}
// The owner test is complete. No participant queues are enabled.
// Only configure a reviewed season, activation time and private form URL after approval.
const draft={enabled:false,season:'',since:'',url:'',receipts:false,invitations:false};
Deno.serve(gmailHandler({verify,probe:false,enabled:false,weekly:false,draft,rpc:createEmailRpc({url:env('SUPABASE_URL'),key:env('SUPABASE_SERVICE_ROLE_KEY')})}));
