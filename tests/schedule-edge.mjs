import assert from 'node:assert/strict';
import fs from 'node:fs';
let handle;
globalThis.Deno={env:{get:()=> 'https://example.invalid'},serve:f=>handle=f};
await import('../supabase/functions/ob-nfl-schedule/index.ts');
const event={id:'42',date:'2025-01-06T01:20Z',competitions:[{competitors:[{homeAway:'home',team:{abbreviation:'GB'}},{homeAway:'away',team:{abbreviation:'BUF'}}]}]};
async function run(expected,{date='2025-01-05',payload={events:[event]},admin=true,allow=true,origin='https://obmemorialfantasyfootball.github.io',data={date},auth='Bearer test'}={}){
 let calls=0;
 globalThis.fetch=async(url,opts)=>{
  calls++;assert.equal(opts.redirect,'error');assert.ok(opts.signal);
  if(url.endsWith('/get_admin_access'))return Response.json({authorized:admin});
  if(url.endsWith('/admin_consume_nfl_retrieval_limit'))return Response.json(allow);
  assert.equal(url,'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+date.replaceAll('-',''));
  assert.equal(opts.headers?.authorization,undefined);
  return Response.json(payload);
 };
 const r=await handle(new Request('https://example.invalid',{method:'POST',headers:{origin,authorization:auth,'content-type':'application/json'},body:JSON.stringify(data)}));
 assert.equal(r.status,expected);
 if([400,401,403,429].includes(expected))assert.ok(calls<3);
 return r.json();
}
assert.equal((await run(200)).games[0].eligible,true);
await run(401,{auth:''});await run(403,{origin:'https://wrong.test'});await run(403,{admin:false});
await run(400,{date:'2025-02-30'});await run(400,{data:{date:'2025-01-05',url:'other'}});
await run(429,{allow:false});await run(503,{allow:1});await run(422,{date:'2025-01-06'});
assert.equal((await run(502,{payload:{events:[],padding:'X'.repeat(1048576)}})).browser_lookup,true);
for(const [code,args] of [[403,{admin:false}],[429,{allow:false}],[400,{date:'bad'}]])assert.equal((await run(code,args)).browser_lookup,undefined);
for(const path of process.argv.slice(2)){
 const payload=JSON.parse(fs.readFileSync(path));
 const date=payload.events[0].date.slice(0,10);
 const r=await run(200,{date,payload});assert.equal(r.games.length,payload.events.length);
 console.log(date,r.games.length);
}
console.log('10 schedule handler cases passed');
