// node tests/ind-phi.mjs <ESPN summary 401873114 JSON> > replay.sql
// Reviewed against NFL gamebook 2026/REG/14/60378. Only run in development.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {reviewedGame} from '../supabase/functions/postseason-nfl-retrieval/reviewed-game.mjs';
const payload=JSON.parse(fs.readFileSync(process.argv[2]));
const expected={external_game_id:'401873114',home:'PHI',away:'IND',kickoff_at:'2026-12-13T18:00:00Z'};
const names={'4429084':'Anthony Richardson Sr.','4050373':'Quez Watkins','4429684':'Anthony Gould','4242335':'Jonathan Taylor','4571557':'Spencer Shrader','4431459':'Tyler Warren'};
const box=payload.boxscore.players.find(p=>p.team.abbreviation==='IND').statistics.flatMap(s=>s.athletes);
const roster=Object.entries(names).map(([external_id,name])=>{
 assert(box.some(p=>p.athlete.id===external_id&&p.athlete.displayName===name));
 return {external_id,team:'IND'};
});
const fg=(id,yards)=>({id,team:'IND',description:'Spencer Shrader '+yards+' Yd Field Goal',yards,points:3,kicker:'4571557'});
const td=(id,yards,receiver)=>({id,team:'IND',description:names[receiver]+' '+yards+' Yd pass from Anthony Richardson Sr. (Spencer Shrader Kick)',yards,points:7,receiver,passer:'4429084',pat:'4571557'});
const assignments=[fg('401873114710',36),td('4018731141573',41,'4050373'),td('4018731141941',5,'4429684'),td('4018731142634',2,'4242335'),fg('4018731143398',23)];
const args={payload,expected,roster,assignments};
import {automaticPreview} from '../supabase/functions/postseason-nfl-retrieval/espn-assignments.mjs';
const manual=reviewedGame(args);
let result=manual;
if(process.argv[3]){
 const page=JSON.parse(fs.readFileSync(process.argv[3]));
 const input={payload,expected,roster,page};
 result=automaticPreview(input);
 assert.deepEqual(result.assignments,assignments);
 assert.deepEqual(result.credits,manual.credits);
 for(const mutate of [
   (p,r)=>r.push(r[0]),(p,r)=>r.splice(0,1),(p,r)=>r[2].athlete=r[0].athlete,
   p=>p.awayScore++,p=>p.statYardage++,p=>p.$ref='invalid',
   (p,r)=>r.find(x=>x.type==='patScorer').athlete=r[0].athlete
 ]){
  const copy=structuredClone(page),play=copy.items.find(p=>p.id===assignments[1].id);
  mutate(play,play.participants);
  assert.throws(()=>automaticPreview({...input,page:copy}));
 }
 assert.throws(()=>automaticPreview({...input,roster:roster.filter(p=>p.external_id!=='4429084')}));
 assert.throws(()=>automaticPreview({...input,page:{...page,pageCount:2}}));
}
assert.deepEqual(result.totals,{PHI:0,IND:27});
assert.equal(result.credits.length,12);
assert.equal(result.credits.filter(c=>c.event_type==='extra_point').length,3);
assert.equal(result.readyForImport,false);
for(const patch of [{pat:null},{points:6},{yards:5},{receiver:'unknown'}])
 assert.throws(()=>reviewedGame({...args,assignments:assignments.map((a,i)=>i===1?{...a,...patch}:a)}));
const changed=structuredClone(payload);changed.scoringPlays[0].awayScore=0;
assert.throws(()=>reviewedGame({...args,payload:changed}));
const sql=fs.readFileSync(new URL('ind-phi.sql.in',import.meta.url),'utf8');
console.log(sql.replace('CREDITS_JSON',()=>JSON.stringify(result.credits).replaceAll("'","''")));
