import {fromEnvironment} from './adapter.mjs';
import assert from 'node:assert/strict';
const env={SUPABASE_URL:'https://tzjxlyllodwhuypzmmfa.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',OB_DRAFT_RATE_SECRET:'x'.repeat(32),OB_DRAFT_ACTIVATED:'true'};
const token='b'.repeat(64),season=crypto.randomUUID();
async function run(active,limited,body,status,count){
 const calls=[];
 const handle=fromEnvironment(n=>n==='OB_DRAFT_ACTIVATED'?active:env[n],async(url,o)=>{
   assert.equal(o.redirect,'error');assert.ok(o.signal);assert.ok(!o.body.includes(token));
   calls.push(url.split('/').pop());
   return Response.json(calls.length===1?!limited:body);
 });
 const result=await handle(new Request('https://example.invalid',{method:'POST',headers:{origin:'https://obmemorialfantasyfootball.github.io','content-type':'application/json'},body:JSON.stringify({season,token})}));
 assert.equal(result.status,status);assert.equal(calls.length,count);
 if(count===2)assert.deepEqual(calls,['consume_submission_limit','get_private_postseason_form']);
 assert.ok(!(await result.text()).includes('private@example.invalid'));
}
await run('false',false,null,503,0);
await run('true',true,null,429,1);
await run('true',false,null,403,2);
await run('true',false,{status:'open',candidates:[],email:'private@example.invalid'},200,2);
