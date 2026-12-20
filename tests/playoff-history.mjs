// Usage: node tests/playoff-history.mjs super.json divisional.json wild.json
// Each input contains ESPN {payload: summary, page: Core plays?limit=400}.
// Outputs a rollback-only database assertion using the existing OB event table.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {automaticPreview} from '../supabase/functions/postseason-nfl-retrieval/espn-assignments.mjs';
import {extractYardage} from '../supabase/functions/postseason-nfl-retrieval/yardage.mjs';
import {boxPlayers,prepareScores,reviewScores} from '../ob-admin/score-cache.mjs';
const games=[
 ['401772988','super_bowl','NE','SEA','2026-02-08T23:30:00Z',13,29,
 {'Jason Myers':35,'Sam Darnold':6,'AJ Barner':10,'Drake Maye':12,'Mack Hollins':14,'Andy Borregales':1,'SEA':16,'Uchenna Nwosu':16,'Rhamondre Stevenson':8},
 [['Sam Darnold','passing',202],['Drake Maye','passing',295],['Kenneth Walker III','rushing',135],['Mack Hollins','receiving',78]]],
 ['401772984','divisional','SEA','SF','2026-01-18T01:00:00Z',41,6,
 {'Jason Myers':16,'Sam Darnold':4,'Jaxon Smith-Njigba':8,'Eddy Pineiro':18,'Kenneth Walker III':26,'SEA':26,'Rashid Shaheed':26},
 [['Brock Purdy','passing',140],['Sam Darnold','passing',124],['Kenneth Walker III','rushing',116],['Cooper Kupp','receiving',60]]],
 ['401772978','wild_card','NE','LAC','2026-01-12T01:15:00Z',16,3,
 {'Andy Borregales':18,'Cameron Dicker':5,'Drake Maye':6,'Hunter Henry':12},
 [['Justin Herbert','passing',159],['Drake Maye','passing',268],['Drake Maye','rushing',66],['Rhamondre Stevenson','receiving',75]]]
];
const events=[],checks={};
for(const [i,[external_game_id,round,home,away,kickoff_at,h,a,points,yards]] of games.entries()){
 const {payload,page}=JSON.parse(fs.readFileSync(process.argv[i+2]));
 const roster=boxPlayers(payload).map(x=>({...x,player_id:crypto.randomUUID()}));
 const expected={external_game_id,home,away,kickoff_at},approved={...expected,round,year:2025};
 expected.year=2025;
 const args={payload,page,expected,roster};
 const result=automaticPreview(args,approved);
 const cache=await prepareScores(expected,async url=>Response.json(url.includes('/plays?')?page:payload),approved);
 assert.deepEqual(reviewScores(cache,expected,cache.players,approved).credits,result.credits);
 assert.deepEqual(result.totals,{[home]:h,[away]:a});
 assert.equal(result.readyForImport,false);
 assert.throws(()=>automaticPreview(args,{...approved,year:2024}));
 assert.throws(()=>automaticPreview(args,{...approved,home:away}));
 if(round==='divisional')assert.throws(()=>automaticPreview(args),/Outside weekly/);
 const stats=extractYardage(args);
 assert.deepEqual(stats.issues,[]);
 for(const [name,col,n] of yards){
  const id=roster.find(x=>x.name===name).player_id;
  assert.equal(stats.rows.find(x=>x.player_id===id)[col],n);
 }
 for(const c of result.credits){
  const name=c.player_id===null?c.team:roster.find(x=>x.external_id===c.player_id).name;
  assert.ok(Object.hasOwn(points,name));
  events.push({who:round+'/'+name,kind:c.event_type,yd:c.yards});
 }
 for(const [name,value] of Object.entries(points))checks[round+'/'+name]=value;
 if(round==='super_bowl'){
  assert.equal(result.credits.filter(c=>c.event_type==='extra_point').length,3);
  const bad=structuredClone(page);
  bad.items.find(x=>x.scoringPlay&&x.pointAfterAttempt?.text==='Two Point Pass').pointAfterAttempt.value=2;
  assert.throws(()=>automaticPreview({...args,page:bad},approved));
 }
 console.error(round,result.totals,result.credits.length,'credits',yards.length,'yardage checks');
}
assert.equal(events.length,39);
const literal=x=>"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
console.log(`begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active limit 1),true) is not null;
do $$
declare s uuid; c uuid; r uuid; totals jsonb;
begin
 insert into public.seasons(year,name,status) values (2025,'Historical playoff replay','draft') returning id into s;
 c:=public.admin_create_contest(s,'regular','Replay');
 r:=public.admin_create_official_rules(c);
 perform public.admin_approve_official_rules(r);
 select jsonb_object_agg(who,pts) into totals from (
 select who,sum(ob_private.approved_event_points(r,kind,yd)) pts
 from jsonb_to_recordset(${literal(events)}) as rows(who text,kind text,yd integer) group by who) q;
 if totals is distinct from ${literal(checks)} then raise exception 'Scoring mismatch %',totals;end if;
end $$;
select '39 credits, 20 recipient totals matched' result;
rollback;`);
