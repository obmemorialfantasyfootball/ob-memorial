import assert from 'node:assert/strict';
let handle,job,finish,claimed=false,requests=0,provider=200;
globalThis.Deno={env:{get:()=> 'https://ob.invalid'},serve:h=>handle=h};
await import('../supabase/functions/ob-nfl-previews/index.ts');
const nonce=crypto.randomUUID();
globalThis.fetch=async(url,opts)=>{
 if(url.startsWith('https://ob.invalid/')){
  const payload=JSON.parse(opts.body);
  if(url.endsWith('ob_claim_nfl_preview')){
   if(payload.p_nonce!==nonce||claimed)return Response.json(null);
   claimed=true;return Response.json(job);
  }
  assert(url.endsWith('ob_finish_nfl_preview'));finish=payload;return Response.json(true);
 }
 assert(url.startsWith('https://site.api.espn.com/apis/site/v2/sports/football/nfl/'));
 assert.equal(opts.redirect,'error');
 assert(!new Headers(opts.headers).has('authorization'));
 requests++;
 if(provider!==200)return new Response(null,{status:provider});
 if(url.includes('scoreboard'))return Response.json({events:[{id:'123',date:'2026-12-21T01:20Z',competitions:[{competitors:[{homeAway:'away',team:{abbreviation:'BUF'}},{homeAway:'home',team:{abbreviation:'GB'}}]}]}]});
 const id=url.split('/').at(-2);
 return Response.json({team:{id,abbreviation:id==='2'?'BUF':'GB'},season:{year:2026},athletes:[{position:'offense',items:[{id,fullName:'Fixture',position:{abbreviation:'QB'},status:{type:'active'}}]}]});
};
const run=async(token=nonce)=>(await handle(new Request('https://ob.invalid/',{method:'POST',headers:{'x-ob-job':token}}))).status;
assert.equal(await run('bad'),401);assert.equal(await run(crypto.randomUUID()),403);assert.equal(requests,0);
job={kind:'schedule',date:'2026-12-20'};
assert.equal(await run(),204);assert.equal(finish.p_data.games[0].eligible,true);
assert.equal(await run(),403);assert.equal(requests,1);
claimed=false;provider=502;
assert.equal(await run(),502);assert.equal(finish.p_error,'ESPN 502');assert.equal(finish.p_data,null);
claimed=false;provider=200;job={kind:'roster',year:2026,away:'BUF',home:'GB'};
assert.equal(await run(),204);assert.equal(finish.p_data.rosters.length,2);
claimed=false;job.year=2025;
assert.equal(await run(),502);assert.equal(finish.p_error,'Season mismatch');
console.log('Single-use jobs, Sunday night cutoff, provider failure and two-team previews passed');
claimed=false;job={kind:'scoring',year:2026,external_game_id:'123'};
const before=requests;
assert.equal(await run(),502);assert.equal(finish.p_error,'Season mismatch');assert.equal(finish.p_data,null);
assert.equal(requests,before+1);
if(process.env.SCORE_CACHE){
 const {reviewScores}=await import('../ob-admin/score-cache.mjs');
 const {readFileSync}=await import('node:fs');
 const {target,data}=JSON.parse(readFileSync(process.env.SCORE_CACHE));
 const reviewed=reviewScores(data,target,data.players);
 assert.equal(reviewed.credits.length,12);
 assert.equal(reviewed.readyForImport,false);
 assert.deepEqual(reviewed.totals,{IND:27,PHI:0});
 assert.throws(()=>reviewScores(data,target,data.players.slice(1)),/assignments/);
 assert.throws(()=>reviewScores(data,{...target,external_game_id:'123'},data.players),/identity/);
 assert.throws(()=>reviewScores(data,{...target,kickoff_at:'2026-12-13T19:00Z'},data.players),/Kickoff/);
 const changed=structuredClone(data);
 changed.assignments[0].yards++;
 assert.throws(()=>reviewScores(changed,target,data.players),/Stale/);
 console.log('Scoring replay, incomplete roster, changed game, kickoff and altered play passed');
}
