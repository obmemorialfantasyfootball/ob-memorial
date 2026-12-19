import assert from 'node:assert/strict';
import {checkedSchedule} from './schedule-review.mjs';
const date='2025-01-05',g={external_game_id:'42',home:'GB',away:'BUF',kickoff_at:'2025-01-06T01:20:00Z'};
const obj={date,games:[g],requires_review:true};
assert.equal(checkedSchedule(obj,date)[0].eligible,true);
for(const patch of [{date:'2025-01-06'},{games:[g,g]},{requires_review:false},{games:[{...g,external_game_id:'invalid'}]},{games:[{...g,kickoff_at:'2025-01-07T01:20:00Z'}]}])assert.throws(()=>checkedSchedule({...obj,...patch},date));
