import assert from 'node:assert/strict';
import {canApprove,lookupField} from './wild-card.mjs';
const p={status:'ready',teams:Array(14),games:Array(6),approved:false,configured:true};
assert.ok(canApprove(p));
for(const differences of [{status:'provisional'},{status:'waiting'},{approved:true},{configured:false},{teams:Array(13)},{games:[]}]){
 assert.ok(!canApprove({...p,...differences}));
}
const flags=[];
assert.equal(await lookupField('s',async(k,a)=>{flags.push(a.p_fetch);return flags.length===2?p:{status:'pending'}},()=>true,async()=>{}),p);
assert.deepEqual(flags,[true,false]);
assert.equal(await lookupField('s',()=>assert.fail(),()=>false),undefined);
