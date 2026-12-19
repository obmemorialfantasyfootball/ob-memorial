import assert from 'node:assert/strict';
import {parseTeamRoster,prepareReviewedGameRoster} from './espn-roster.mjs';
const athlete={id:'1',fullName:'Test Player',position:{abbreviation:'QB'}};
const fixture={team:{abbreviation:'KC'},athletes:[{items:[athlete]}]};
let count=0;function test(fn){fn();count++;}
test(()=>assert.deepEqual(parseTeamRoster(fixture,'KC'),{team:'KC',players:[{external_id:'1',name:'Test Player',position:'QB'}]}));
test(()=>assert.throws(()=>parseTeamRoster(fixture,'BUF'),/mismatch/));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[]},'KC')));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[{}]},'KC')));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[{items:[athlete,athlete]}]},'KC'),/Duplicate/));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[{items:[{...athlete,id:1}]}]},'KC')));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[{items:[{...athlete,position:{abbreviation:'BAD'}}]}]},'KC')));
test(()=>assert.throws(()=>parseTeamRoster({...fixture,athletes:[{items:Array.from({length:201},(_,i)=>({...athlete,id:String(i)}))}]},'KC'),/too large/));
const args={home:'KC',away:'BUF',assignments:[{external_id:'1',team:'KC'}]};
test(()=>assert.throws(()=>prepareReviewedGameRoster(args),/review required/));
test(()=>assert.deepEqual(prepareReviewedGameRoster({...args,reviewed:true}),args.assignments));
test(()=>assert.throws(()=>prepareReviewedGameRoster({...args,reviewed:true,assignments:[{external_id:'1',team:'DAL'}]}),/Nonparticipating/));
test(()=>assert.throws(()=>prepareReviewedGameRoster({...args,reviewed:true,assignments:[...args.assignments,...args.assignments]}),/Duplicate/));
console.log(`${count}/12 ESPN roster tests passed`);
