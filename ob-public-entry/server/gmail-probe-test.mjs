import assert from 'node:assert/strict';
import {gmailHandler,account} from './gmail.mjs';
let claimed=false,finished=false;
const rpc=async(name,args)=>{
 if(name==='ob_claim_gmail_probe'){if(claimed)return null;claimed=true;return 'test-id'}
 assert.equal(name,'ob_finish_gmail_probe');
 assert.equal(args.p_id,'test-id');
 if(finished)return false;
 finished=true;return true;
};
const h=gmailHandler({rpc,probe:true,verify:async token=>({email_verified:true,email:token==='ok'?account:'wrong'})});
const call=(action,token='ok')=>h(new Request('https://mock.invalid/'+action,{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({id:'test-id',attempt:1,outcome:'accepted',to:'ignored@example.invalid'})}));
assert.equal((await call('claim','bad')).status,403);
assert.equal((await (await call('ready')).json()).ready,false);
const job=await (await call('claim')).json();
assert.equal(job.to,account);
assert.equal(job.text.match(/^Group /gm).length,14);
assert.deepEqual(await (await call('claim')).json(),{});
assert.equal((await call('finish')).status,200);
assert.equal((await call('finish')).status,409);
console.log('Owner-only check passed');
