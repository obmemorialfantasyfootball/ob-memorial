import assert from 'node:assert/strict';
let run,answer,host='obmemorialfantasyfootball.github.io',calls=0;
globalThis.Deno={serve:f=>run=f,env:{get:k=>k==='TURNSTILE_HOSTNAME'?host:'fixture'}};
globalThis.fetch=async url=>{calls++;assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');return Response.json(answer)};
await import('../supabase/functions/ob-entry-check/index.ts');
const check=async(token='sample',origin='https://obmemorialfantasyfootball.github.io')=>run(new Request('https://example.invalid',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token})}));
assert.equal((await check('sample','https://example.invalid')).status,403);
assert.equal((await check('')).status,400);
assert.equal((await check('x'.repeat(4000))).status,413);
assert.equal(calls,0);
const ok={success:true,hostname:host,action:'entry_check'};
for(const patch of [{hostname:'wrong'},{action:'entry'},{success:false}]){
 answer={...ok,...patch};assert.equal((await check()).status,422);
}
answer=ok;assert.deepEqual(await (await check()).json(),{verified:true});
host='wrong';assert.equal((await check()).status,503);
console.log('Eight checks passed');
