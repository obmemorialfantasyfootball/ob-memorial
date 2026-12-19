import assert from 'node:assert/strict';import {reviewRecipients} from './recipient-review.mjs';
const expected={external_game_id:'123',home:'KC',away:'BUF',kickoff_at:'2025-10-05T17:00:00Z'};
const payload={header:{id:'123',competitions:[{id:'123',date:expected.kickoff_at,status:{type:{completed:true,state:'post',name:'STATUS_FINAL'}},competitors:[{homeAway:'home',team:{id:'12',abbreviation:'KC'},score:'6'},{homeAway:'away',team:{id:'2',abbreviation:'BUF'},score:'0'}]}]},scoringPlays:[{id:'1',team:{id:'12'},type:{text:'Passing Touchdown'},text:'Example touchdown'}]};
const a={id:'1',team:'KC',source_type:'Passing Touchdown',source_text:'Example touchdown',kind:'passing_td',yards:35,participants:{passer:'11',receiver:'22'}};
const args={payload,expected,assignments:[a],roster:[{external_id:'11',team:'KC'},{external_id:'22',team:'KC'},{external_id:'33',team:'BUF'}],reviewed:true};
const r=reviewRecipients(args);assert.equal(r.readyForReview,true);assert.equal(r.rows.length,2);assert.equal(r.totals.KC,6);
for(const change of [{reviewed:false},{assignments:[]},{assignments:[{...a,source_text:'changed'}]},{assignments:[{...a,participants:{passer:'11',receiver:'33'}}]},{assignments:[{...a,participants:{passer:'11',receiver:'11'}}]},{assignments:[{...a,participants:{passer:'11',receiver:'99'}}]},{roster:[...args.roster,args.roster[0]]}])assert.throws(()=>reviewRecipients({...args,...change}));
assert.equal(reviewRecipients({...args,assignments:[{...a,yards:100}]}).readyForReview,false);console.log('Recipient review: 11 assertions passed');
