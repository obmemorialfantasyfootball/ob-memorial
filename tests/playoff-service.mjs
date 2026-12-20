// Same local ESPN input files as playoff-history.mjs. No live writes or requests.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {boxPlayers} from '../ob-admin/score-cache.mjs';
import {loadReview} from '../ob-admin/postseason-auto-review.mjs';
let handler;
globalThis.Deno={serve:f=>handler=f,env:{get:()=> 'https://fixture.invalid'}};
await import('../supabase/functions/postseason-nfl-retrieval/index.ts');
const season=crypto.randomUUID(),game=crypto.randomUUID();
for(const [i,path] of process.argv.slice(2).entries()){
 const {payload,page}=JSON.parse(fs.readFileSync(path)),g=payload.header.competitions[0];
 const roster=boxPlayers(payload).map(x=>({player_id:crypto.randomUUID(),name:x.name,team:x.team,external_player_id:x.external_id,external_source:'espn'}));
 const q={game_id:game,rosters_published:true,scoring_approved:false,external_source:'espn',external_game_id:g.id,kickoff:g.date,
 home_team:g.competitors.find(x=>x.homeAway==='home').team.abbreviation,away_team:g.competitors.find(x=>x.homeAway==='away').team.abbreviation,
 roster,required_players:[roster[0].player_id],round:['super_bowl','divisional','wild_card'][i],existing_event_count:0,existing_yardage_count:0};
 globalThis.fetch=async(url,options)=>{
  if(url.endsWith('/admin_get_postseason_scoring_requirements'))return Response.json(q);
  if(url.endsWith('/admin_consume_nfl_retrieval_limit'))return Response.json(true);
  assert.equal(options.headers?.authorization,undefined);
  if(url.endsWith('summary?event='+g.id))return Response.json(payload);
  assert.ok(url.endsWith('/'+g.id+'/plays?limit=400'));
  return Response.json(page);
 };
 const request=async(_,o)=>{
  const res=await handler(new Request('https://fixture.invalid',{...o,headers:{authorization:'Bearer fixture','Content-Type':'application/json'}}));
  assert.equal(res.status,200);return res.json();
 };
 const data=await loadReview({request,season,game});
 assert.ok(data.audit.reconciled&&data.preview.readyForReview&&!data.preview.complete);
 assert.equal(data.preview.credits.length,[16,16,7][i]);
 assert.ok(data.preview.credits.every(c=>c.player_id===null||roster.some(p=>p.player_id===c.player_id)));
 assert.ok(data.preview.issues.every(x=>x.reason==='Verify missing yardage'));
 if(process.env.OB_SAMPLE&&i===2)fs.writeFileSync(process.env.OB_SAMPLE,JSON.stringify({...data,season,version:4,summary:{header:{id:g.id}},requires_review:true}));
 page.pageCount=2;
 const blocked=await loadReview({request,season,game});
 assert.equal(blocked.preview.readyForReview,false);assert.equal(blocked.preview.credits.length,0);
 console.log(q.round,'service to admin review and incomplete page rejection passed');
}
