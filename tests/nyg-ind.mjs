// Supply ESPN summary and Core plays?limit=400 for 401873088, in that order.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {automaticPreview,retrievePlayPage} from '../supabase/functions/postseason-nfl-retrieval/espn-assignments.mjs';
const payload=JSON.parse(fs.readFileSync(process.argv[2]));
const expected={external_game_id:'401873088',home:'IND',away:'NYG',kickoff_at:'2026-11-29T18:00:00Z'};
const page=await retrievePlayPage(expected.external_game_id,async(url,opts)=>{
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.redirect,'error');
 assert(url.endsWith('/401873088/competitions/401873088/plays?limit=400'));
 return new Response(fs.readFileSync(process.argv[3]));
});
// Independent replay roster only. Live use requires the administrator's roster.
const roster=payload.boxscore.players.flatMap(t=>[...new Set(t.statistics.flatMap(s=>s.athletes.map(a=>a.athlete.id)))].map(external_id=>({external_id,team:t.team.abbreviation})));
const r=automaticPreview({payload,expected,page,roster});
assert.deepEqual(r.totals,{IND:30,NYG:34});
assert.equal(r.assignments.length,12);
assert.equal(r.credits.length,21);
for(const key of ['defense_return_td','return_td']){
 const rows=r.credits.filter(c=>c.event_type===key);
 assert.equal(rows.length,1);
 assert.equal(rows[0].yards,67);
 assert.equal(rows[0].team,'NYG');
}
assert.equal(r.readyForImport,false);
assert.equal(r.requiresHumanReview,true);
console.log('Giants at Colts replay passed');
