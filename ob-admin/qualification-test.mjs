import assert from 'node:assert/strict';
import {qualificationState} from './qualification.mjs';
const candidates=Array.from({length:10},(_,i)=>({participant_id:String(i),participant_name:'Practice '+i,total_points:i}));
const p={status:'preview_ready',candidate_count:10,unpublished_weeks:0,candidates};
assert.equal(qualificationState(p,null,true).ready,true);
for(const state of [qualificationState(p,null,false),qualificationState(p,{candidates},true),
 qualificationState({...p,unpublished_weeks:1},null,true),qualificationState({...p,cutoff_tie:true},null,true),
 qualificationState({...p,candidates:candidates.slice(1)},null,true)])assert.ok(!state.ready);
assert.throws(()=>qualificationState({...p,candidates:Array(10).fill(candidates[0])},null,true));
console.log('Qualification readiness, duplicates, inactive, pending, cutoff and locked states passed');
const imported={...p,source:'website',through_week:14};
assert.match(qualificationState(imported,null,false).message,/Provisional totals through Week 14/);
assert.ok(!qualificationState(imported,null,false).ready);
assert.ok(!qualificationState({...imported,status:'website_review'},null,true).ready);
assert.ok(!qualificationState({...imported,unpublished_weeks:1},null,true).ready);
assert.equal(qualificationState(imported,null,true).ready,true);
