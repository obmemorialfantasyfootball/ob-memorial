import assert from 'node:assert/strict';
import {lookupByes} from './bye-rosters.mjs';
const rows=['IND','GB'].map((team,i)=>({team,position:'WR',external_id:String(i),requested:'2026-12-19'}));
const flags=[];
const data=await lookupByes('s',async(name,args)=>{
 assert.equal(name,'owner_bye_rosters');
 flags.push(args.p_fetch);
 return flags.length<3?{status:'pending'}:{status:'ready',rows};
},()=>true,async()=>{});
assert.deepEqual(flags,[true,false,false]);assert.equal(data.rows,rows);
for(const status of ['inactive','locked','schedule','limited','expired','failed','pending']){
 const response=await lookupByes('s',async()=>({status}),()=>true,async()=>{});
 assert.ok(response.message&&!response.rows);
}
let current=true;
assert.equal(await lookupByes('s',async()=>{current=false;return {status:'ready',rows}},()=>current),undefined);
await assert.rejects(lookupByes('s',async()=>({status:'ready',rows:rows.slice(0,1)}),()=>true));
