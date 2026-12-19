import assert from 'node:assert/strict';
import {createOperations} from './operations.mjs';
const secret='x'.repeat(32), calls=[];
const rpc=async(n,a)=>{calls.push([n,a]);return n==='claim_confirmation_emails'?[]:2;};
const req=(path='process',auth=secret,method='POST')=>new Request('https://example.invalid/'+path,{method,headers:{authorization:'Bearer '+auth}});
const h=createOperations({rpc,secret,enabled:true});
assert.equal((await createOperations({})(req())).status,503);
assert.throws(()=>createOperations({enabled:true,secret:'short'}));
assert.equal((await h(req('process','bad'))).status,401);
assert.equal((await h(req('process',secret,'GET'))).status,405);
assert.equal(calls.length,0);
assert.equal((await h(req('unknown'))).status,404);
assert.deepEqual(await (await h(req())).json(),{claimed:0,recorded:0,recovered:2});
assert.deepEqual(calls.map(x=>x[0]),['claim_confirmation_emails','retry_confirmation_notifications']);
assert.deepEqual(await (await h(req('cleanup'))).json(),{notifications:2,limits:2});
assert.deepEqual(calls.slice(2).map(x=>x[0]),['cleanup_confirmation_notifications','cleanup_submission_limits']);
assert.equal((await createOperations({enabled:true,secret,rpc:async()=>{throw Error('private');}})(req())).status,503);
console.log('11 operations assertions passed');
for(const reason of ['slow','write-error','limit']){
 let n=0;
 const worker=createOperations({enabled:true,secret,now:()=>reason==='slow'?n*46000:0,
  rpc:async(name,args)=>{
   if(name==='claim_confirmation_emails'){
    assert.equal(args.p_limit,1);
    return [{email_log_id:String(++n),attempt_count:1}];
   }
   if(name==='get_confirmation_receipt')throw Error('Temporary read failure');
   if(name==='record_confirmation_email_outcome'){
    assert.equal(args.p_outcome,'retryable');
    if(reason==='write-error')throw Error('Offline');
   }
   return 0;
  }});
 const result=await (await worker(req())).json();
 assert.equal(result.claimed,reason==='limit'?10:1);
 assert.equal(result.recorded,reason==='write-error'?0:result.claimed);
}
console.log('Time budget, record failure and batch cap passed');
