const id='11111111-1111-1111-1111-111111111111',kickoff='2026-01-11T18:00:00Z';
const r={external_source:'espn',external_game_id:'1',rosters_published:true,scoring_approved:false,home_team:'KC',away_team:'BUF',kickoff,round:'wild_card',roster:[{external_source:'espn',external_player_id:'11',player_id:id,team:'KC'}],required_players:[id]};
const p={header:{id:'1',competitions:[{id:'1',date:kickoff,status:{type:{completed:true,state:'post',name:'STATUS_FINAL'}},competitors:[{homeAway:'home',team:{id:'1',abbreviation:'KC'},score:'7'},{homeAway:'away',team:{id:'2',abbreviation:'BUF'},score:'0'}]}]},scoringPlays:[{id:'p1',team:{id:'1'},type:{text:'Touchdown'},text:'Touchdown'}],boxscore:{players:['KC','BUF'].map(abbreviation=>({team:{abbreviation},statistics:[]}))}};
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {canonicalTeam} from '../supabase/functions/postseason-nfl-retrieval/teams.mjs';
let handler;
globalThis.Deno={serve:fn=>handler=fn,env:{get:k=>k==='SUPABASE_URL'?'https://example.test':'test'}};
await import('../supabase/functions/postseason-nfl-retrieval/index.ts');
const game='22222222-2222-2222-2222-222222222222',season=id,body=JSON.stringify({game,season});
const req={...r,game_id:game,existing_event_count:0,existing_yardage_count:0};
async function run(status,{q=req,summary=p,limit=true,headers={},method='POST',data=body,denied=false}={}){
 const calls=[];
 globalThis.fetch=async(url,opts)=>{
   calls.push(url);assert.equal(opts.redirect,'error');assert.ok(opts.signal);
   if(url.endsWith('/admin_get_postseason_scoring_requirements')){
     assert.equal(opts.headers.authorization,'Bearer fixture');
     assert.deepEqual(JSON.parse(opts.body),{p_season:season,p_game:game});
     return Response.json(q,{status:denied?403:200});
   }
   if(url.endsWith('/admin_consume_nfl_retrieval_limit'))return Response.json(limit);
   assert.equal(url,'https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+q.external_game_id);
   assert.equal(opts.headers.authorization,undefined);
   return Response.json(summary);
 };
 const response=await handler(new Request('https://example.test',{method,headers:{authorization:'Bearer fixture','Content-Type':'application/json',...headers},body:method==='POST'?data:undefined}));
 assert.equal(response.status,status);
 if([401,400,405,415,204].includes(status))assert.equal(calls.length,0);
 if([409,429,403,503].includes(status))assert.ok(calls.length<3);
 if(status===200){const v=await response.json();assert.equal(v.preview.readyForImport,false);assert.equal(v.requires_review,true);assert.equal(v.preview.complete,false);return v}
}
await run(204,{method:'OPTIONS'});await run(405,{method:'GET'});await run(401,{headers:{authorization:''}});
await run(403,{headers:{origin:'https://invalid.test'}});await run(415,{headers:{'content-type':'text/plain'}});
await run(400,{data:' '.repeat(2049)+body});await run(400,{data:JSON.stringify({game,season,url:'bad'})});
await run(403,{denied:true});await run(409,{q:{...req,scoring_approved:true}});await run(409,{q:{...req,game_id:id}});
await run(429,{limit:false});await run(503,{limit:'true'});await run(502,{summary:{}});await run(502,{summary:{...p,large:'x'.repeat(4194304)}});
await run(422,{q:{...req,roster:[]}});
const v=await run(200);
const {loadReview}=await import('../ob-admin/postseason-auto-review.mjs');
const load=async response=>loadReview({request:async()=>response,season,game});
assert.deepEqual((await load(v)).preview,v.preview);
for(const edit of [x=>x.version=2,x=>x.season=game,x=>x.preview.readyForImport=true,x=>x.preview.complete=true,x=>x.preview.yardage=[],x=>x.audit.reconciled=true]){
 const clone=structuredClone(v);edit(clone);await assert.rejects(load(clone));
}assert.equal(v.preview.yardage[0].passing,null);
if(process.env.SAMPLE)fs.writeFileSync(process.env.SAMPLE,JSON.stringify(v));
console.log('16 local handler cases passed');
for(const file of process.argv.slice(2)){
 const summary=JSON.parse(fs.readFileSync(file)),c=summary.header.competitions[0];
 const team=side=>canonicalTeam(c.competitors.find(t=>t.homeAway===side).team.abbreviation);
 const roster=new Map();
 for(const t of summary.boxscore.players)for(const cat of t.statistics)for(const a of cat.athletes??[]){
 const key=a.athlete.id;
 if(!roster.has(key))roster.set(key,{player_id:crypto.randomUUID(),name:a.athlete.displayName,external_source:'espn',external_player_id:key,team:canonicalTeam(t.team.abbreviation)});
 }
 const q={...req,kickoff:c.date,external_game_id:c.id,home_team:team('home'),away_team:team('away'),roster:[...roster.values()],required_players:[roster.values().next().value.player_id]};
 if(summary.header.season.type===2){
 const expected={home:q.home_team,away:q.away_team,kickoff_at:new Date(q.kickoff).toISOString(),external_game_id:c.id};
 const args={payload:summary,expected,roster:q.roster.map(x=>({...x,external_id:x.external_player_id})),evidence:[]};
 const regular=(await import('../supabase/functions/postseason-nfl-retrieval/game-preview.mjs')).previewGame(args);
 assert.equal(regular.readyForReview,false);
 const final=(await import('../supabase/functions/postseason-nfl-retrieval/espn-summary.mjs')).inspectSummary(summary,expected);
 const audit=(await import('../supabase/functions/postseason-nfl-retrieval/reconcile.mjs')).reconcile(final,summary);
 console.log(c.id,'Sunday',audit.totals,audit.issues);
 assert.ok(audit.reconciled);
 continue;
}
const x=await run(200,{q,summary});
 console.log(c.id,x.audit.totals,x.audit.issues,x.preview.yardage.length);
 assert.equal(x.audit.reconciled,true);
 const bad=structuredClone(summary);bad.header.competitions[0].competitors[0].score='99';
 assert.equal((await run(200,{q,summary:bad})).audit.reconciled,false);
}
