import assert from 'node:assert/strict';
import {draftRosters} from './draft-review.mjs';
for(const mode of ['Fixed','Snake']){
 const entrants=Array.from({length:10},(_,i)=>({participant_id:'p'+i,participant_name:'Practice '+i,submitted:true}));
 const pool=[],draft={assigned_count:90,status:'simulation_complete',picks:[]};
 for(const [r,position] of 'QB RB RB WR WR WR TE K DST'.split(' ').entries()){
  for(let t=0;t<10;t++){
   const id='a'+pool.length;
   pool.push({id,team:'IND',verified:position!=='DST',name:id,position});
   draft.picks.push({position,round:r+1,turn:t+1,candidate_id:id,participant_id:'p'+(mode==='Snake'&&r%2?9-t:t)});
  }
 }
 const reviewed=draftRosters(draft,entrants,pool);
 assert.equal(reviewed.mode,mode);
 assert.ok(reviewed.teams.every(x=>x.picks.length===9));
 for(const change of [d=>d.picks.pop(),d=>d.picks[1].candidate_id='a0',d=>d.picks[41].participant_id='p0',d=>d.status='preferences_exhausted']){
  const copy=structuredClone(draft);change(copy);
  assert.throws(()=>draftRosters(copy,entrants,pool));
 }
 pool[0].verified=false;
 assert.throws(()=>draftRosters(draft,entrants,pool));
}
console.log('Fixed and snake allocation, incomplete, duplicate, participant order, exhausted and missing evidence passed');
